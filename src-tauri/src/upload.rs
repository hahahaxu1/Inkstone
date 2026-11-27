use crate::error::{AppError, AppResult};
use crate::images::resolve_image_path;
use base64::Engine as _;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageUploadRequest {
    pub source: String,
    pub document_path: String,
    pub workspace_root: Option<String>,
    pub adapter: String,
    pub executable: Option<String>,
    pub custom_command: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageUploaderTestRequest {
    pub adapter: String,
    pub executable: Option<String>,
    pub custom_command: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageUploadResult {
    pub url: String,
    pub output: String,
}

fn extract_url(stdout: &str, stderr: &str) -> Option<String> {
    let url_pattern = Regex::new(r#"https?://[^\s"'<>]+"#).ok()?;
    url_pattern
        .find(stdout)
        .or_else(|| url_pattern.find(stderr))
        .map(|value| {
            value
                .as_str()
                .trim_end_matches(['.', ',', ')', ']'])
                .to_string()
        })
        .or_else(|| {
            stdout
                .lines()
                .chain(stderr.lines())
                .rev()
                .map(str::trim)
                .find(|line| !line.is_empty())
                .map(ToOwned::to_owned)
        })
}

fn executable(adapter: &str, configured: Option<&str>) -> AppResult<PathBuf> {
    if let Some(path) = configured.filter(|value| !value.trim().is_empty()) {
        return Ok(PathBuf::from(path));
    }
    match adapter {
        "picgo" => Ok(PathBuf::from("picgo")),
        "piclist" => Ok(PathBuf::from("piclist")),
        _ => Err(AppError::new(
            "uploader_not_configured",
            "Choose PicGo, PicList, or configure a custom upload command.",
        )),
    }
}

fn run_program(program: &Path, args: &[String]) -> AppResult<(String, String)> {
    let output = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .output()
        .map_err(|error| AppError::new("uploader_start_failed", error.to_string()))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !output.status.success() {
        return Err(AppError::new(
            "uploader_failed",
            if stderr.trim().is_empty() {
                stdout.trim()
            } else {
                stderr.trim()
            }
            .to_string(),
        ));
    }
    Ok((stdout, stderr))
}

fn upload_resolved_source(
    source: &Path,
    adapter: &str,
    configured_executable: Option<&str>,
    custom_command: Option<&str>,
) -> AppResult<ImageUploadResult> {
    let adapter = adapter.to_ascii_lowercase();
    let (stdout, stderr) = match adapter.as_str() {
        "picgo" | "piclist" => run_program(
            &executable(&adapter, configured_executable)?,
            &["upload".to_string(), source.to_string_lossy().to_string()],
        )?,
        "custom" => {
            let template = custom_command
                .filter(|value| !value.trim().is_empty())
                .ok_or_else(|| {
                    AppError::new("uploader_not_configured", "Custom upload command is empty.")
                })?;
            let command = template
                .replace("${file}", &source.to_string_lossy())
                .replace(
                    "${name}",
                    source
                        .file_name()
                        .and_then(|value| value.to_str())
                        .unwrap_or("image"),
                )
                .replace(
                    "${dir}",
                    &source.parent().unwrap_or(Path::new("")).to_string_lossy(),
                );
            run_program(
                Path::new("cmd.exe"),
                &[
                    "/D".to_string(),
                    "/S".to_string(),
                    "/C".to_string(),
                    command,
                ],
            )?
        }
        _ => {
            return Err(AppError::new(
                "uploader_not_configured",
                "Image uploader is disabled.",
            ));
        }
    };
    let combined = format!("{stdout}\n{stderr}").trim().to_string();
    let url = extract_url(&stdout, &stderr).ok_or_else(|| {
        AppError::new(
            "uploader_result_missing",
            "Uploader did not return a URL or path.",
        )
    })?;
    Ok(ImageUploadResult {
        url,
        output: combined,
    })
}

#[tauri::command]
pub async fn upload_image(request: ImageUploadRequest) -> AppResult<ImageUploadResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let source = resolve_image_path(
            &request.source,
            Path::new(&request.document_path),
            request.workspace_root.as_deref().map(Path::new),
        )?;
        upload_resolved_source(
            &source,
            &request.adapter,
            request.executable.as_deref(),
            request.custom_command.as_deref(),
        )
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn test_image_uploader(
    request: ImageUploaderTestRequest,
) -> AppResult<ImageUploadResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let directory = tempfile::tempdir()
            .map_err(|error| AppError::new("temporary_file_failed", error.to_string()))?;
        let source = directory.path().join("inkstone-upload-test.png");
        let bytes = base64::engine::general_purpose::STANDARD
            .decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2ZQAAAABJRU5ErkJggg==")
            .map_err(|error| AppError::new("temporary_file_failed", error.to_string()))?;
        std::fs::write(&source, bytes)?;
        upload_resolved_source(
            &source,
            &request.adapter,
            request.executable.as_deref(),
            request.custom_command.as_deref(),
        )
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_upload_url() {
        assert_eq!(
            extract_url("Uploaded: https://example.com/image.png\n", "").as_deref(),
            Some("https://example.com/image.png")
        );
    }

    #[test]
    fn custom_uploader_accepts_echoed_url() {
        let directory = tempfile::tempdir().unwrap();
        let source = directory.path().join("image.png");
        std::fs::write(&source, b"not-a-real-image").unwrap();
        let result = upload_resolved_source(
            &source,
            "custom",
            None,
            Some("echo https://example.com/inkstone-upload-test.png"),
        )
        .unwrap();
        assert_eq!(result.url, "https://example.com/inkstone-upload-test.png");
    }

    #[test]
    fn falls_back_to_last_output_line() {
        assert_eq!(
            extract_url("noise\n/path/image.png\n", "").as_deref(),
            Some("/path/image.png")
        );
    }
}
