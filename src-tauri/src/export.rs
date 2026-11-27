use crate::atomic_file::write_atomic;
use crate::error::{AppError, AppResult};
use base64::Engine as _;
use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HtmlExportRequest {
    pub title: String,
    pub body_html: String,
    pub standalone: bool,
    pub include_styles: bool,
    pub output_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub path: String,
    pub format: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PandocInfo {
    pub available: bool,
    pub path: String,
    pub version: String,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageExportRequest {
    pub title: String,
    pub data_url: String,
    pub format: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PandocExportRequest {
    pub source_path: Option<String>,
    pub markdown: String,
    pub title: String,
    pub target: String,
    pub raw_target: Option<String>,
    pub output_path: Option<String>,
    pub pandoc_path: Option<String>,
    #[serde(default)]
    pub extra_args: Vec<String>,
    pub reference_doc: Option<String>,
    pub pdf_engine: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomExportRequest {
    pub source_path: Option<String>,
    pub markdown: String,
    pub title: String,
    pub program: String,
    #[serde(default)]
    pub args: Vec<String>,
    pub output_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PandocImportRequest {
    pub path: Option<String>,
    pub pandoc_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PandocImportResult {
    pub path: String,
    pub markdown: String,
    pub title: String,
}

fn default_export_style() -> &'static str {
    r#"
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #f7f4ed; color: #23221f; }
.inkstone-export { width: min(820px, calc(100% - 64px)); margin: 0 auto; padding: 64px 0 96px; font-family: "Iowan Old Style", "Palatino Linotype", "Noto Serif CJK SC", Georgia, serif; font-size: 17px; line-height: 1.78; }
.inkstone-export h1, .inkstone-export h2, .inkstone-export h3, .inkstone-export h4, .inkstone-export h5, .inkstone-export h6 { font-family: "Segoe UI Variable", "Segoe UI", sans-serif; line-height: 1.25; margin: 1.8em 0 .7em; }
.inkstone-export h1 { font-size: 2.15em; letter-spacing: -.025em; }
.inkstone-export h2 { font-size: 1.55em; }
.inkstone-export h3 { font-size: 1.25em; }
.inkstone-export p, .inkstone-export ul, .inkstone-export ol, .inkstone-export blockquote, .inkstone-export pre, .inkstone-export table { margin: .9em 0; }
.inkstone-export a { color: #586f63; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.inkstone-export blockquote { margin-left: 0; padding: .25em 0 .25em 1.25em; border-left: 3px solid #9db8a9; color: #58655e; }
.inkstone-export code { font-family: "Cascadia Mono", "JetBrains Mono", Consolas, monospace; font-size: .88em; background: #ece8df; padding: .16em .35em; border-radius: 4px; }
.inkstone-export pre { overflow: auto; padding: 18px 20px; background: #242520; color: #eae5da; border-radius: 6px; }
.inkstone-export pre code { padding: 0; background: none; color: inherit; }
.inkstone-export img, .inkstone-export svg { max-width: 100%; height: auto; }
.inkstone-export table { width: 100%; border-collapse: collapse; }
.inkstone-export th, .inkstone-export td { border: 1px solid #d7d1c5; padding: 9px 12px; text-align: left; vertical-align: top; }
.inkstone-export th { background: #ece8df; font-family: "Segoe UI Variable", "Segoe UI", sans-serif; }
.inkstone-export hr { border: 0; border-top: 1px solid #d7d1c5; margin: 2em 0; }
.inkstone-export mark { background: #f3e3ad; }
.inkstone-export .task-list-item { list-style: none; }
.inkstone-export .task-list-item input { margin-right: .55em; }
@media print { body { background: white; } .inkstone-export { width: auto; max-width: none; padding: 0; } a { color: inherit; } }
"#
}

fn html_document(request: &HtmlExportRequest) -> String {
    let style = if request.include_styles {
        format!("<style>{}</style>", default_export_style())
    } else {
        String::new()
    };
    if !request.standalone {
        return request.body_html.clone();
    }
    format!(
        "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{}</title>\n{style}\n</head>\n<body>\n<main class=\"inkstone-export\">\n{}\n</main>\n</body>\n</html>\n",
        escape_html(&request.title),
        request.body_html
    )
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn safe_file_stem(value: &str) -> String {
    let sanitized: String = value
        .chars()
        .map(|character| {
            if character.is_alphanumeric() || matches!(character, '-' | '_' | ' ') {
                character
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = sanitized.trim();
    if trimmed.is_empty() {
        "Inkstone Export".to_string()
    } else {
        trimmed.chars().take(80).collect()
    }
}

#[tauri::command]
pub async fn export_html(request: HtmlExportRequest) -> AppResult<ExportResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = match request.output_path.as_deref() {
            Some(path) => PathBuf::from(path),
            None => FileDialog::new()
                .set_title("Export HTML")
                .set_file_name(format!("{}.html", safe_file_stem(&request.title)))
                .add_filter("HTML", &["html", "htm"])
                .save_file()
                .ok_or_else(|| AppError::new("export_cancelled", "Export was cancelled."))?,
        };
        write_atomic(&path, html_document(&request).as_bytes())?;
        Ok(ExportResult {
            path: path.to_string_lossy().to_string(),
            format: "html".to_string(),
        })
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

fn detect_pandoc_path(configured: Option<&str>) -> Option<PathBuf> {
    if let Some(path) = configured.filter(|path| !path.trim().is_empty()) {
        let path = PathBuf::from(path);
        if path.is_file() {
            return Some(path);
        }
    }
    let output = Command::new("pandoc").arg("--version").output().ok()?;
    if output.status.success() {
        Some(PathBuf::from("pandoc"))
    } else {
        None
    }
}

pub fn pandoc_info(configured: Option<&str>) -> PandocInfo {
    let Some(path) = detect_pandoc_path(configured) else {
        return PandocInfo {
            available: false,
            path: String::new(),
            version: String::new(),
            error: Some(
                "Pandoc was not found. Install Pandoc or choose its executable in Preferences."
                    .to_string(),
            ),
        };
    };
    match Command::new(&path).arg("--version").output() {
        Ok(output) if output.status.success() => {
            let version = String::from_utf8_lossy(&output.stdout)
                .lines()
                .next()
                .unwrap_or_default()
                .trim()
                .to_string();
            PandocInfo {
                available: true,
                path: path.to_string_lossy().to_string(),
                version,
                error: None,
            }
        }
        Ok(output) => PandocInfo {
            available: false,
            path: path.to_string_lossy().to_string(),
            version: String::new(),
            error: Some(String::from_utf8_lossy(&output.stderr).trim().to_string()),
        },
        Err(error) => PandocInfo {
            available: false,
            path: path.to_string_lossy().to_string(),
            version: String::new(),
            error: Some(error.to_string()),
        },
    }
}

#[tauri::command]
pub fn get_pandoc_info(pandoc_path: Option<String>) -> PandocInfo {
    pandoc_info(pandoc_path.as_deref())
}

fn pandoc_target(
    target: &str,
    raw_target: Option<&str>,
) -> AppResult<(&'static str, &'static str, &'static str)> {
    match target {
        "docx" => Ok(("docx", "Word document", "docx")),
        "odt" => Ok(("odt", "OpenDocument", "odt")),
        "rtf" => Ok(("rtf", "Rich Text Format", "rtf")),
        "epub" => Ok(("epub3", "EPUB", "epub")),
        "latex" => Ok(("latex", "LaTeX", "tex")),
        "mediawiki" => Ok(("mediawiki", "MediaWiki", "wiki")),
        "rst" => Ok(("rst", "reStructuredText", "rst")),
        "textile" => Ok(("textile", "Textile", "textile")),
        "opml" => Ok(("opml", "OPML", "opml")),
        "native" => Ok(("native", "Pandoc native", "native")),
        "gfm" => Ok(("gfm", "GitHub Markdown", "md")),
        "commonmark" => Ok(("commonmark", "CommonMark", "md")),
        "markdown-strict" => Ok(("markdown_strict", "Strict Markdown", "md")),
        "html" => Ok(("html5", "HTML", "html")),
        "pdf" => Ok(("pdf", "PDF", "pdf")),
        "custom" => {
            let _raw = raw_target
                .filter(|value| !value.trim().is_empty())
                .ok_or_else(|| {
                    AppError::new(
                        "invalid_export_target",
                        "A custom Pandoc target is required.",
                    )
                })?;
            Ok(("custom", "Custom export", "txt"))
        }
        _ => Err(AppError::new(
            "invalid_export_target",
            "Unsupported Pandoc export target.",
        )),
    }
}

fn pandoc_reader(path: Option<&Path>) -> &'static str {
    match path
        .and_then(|path| path.extension())
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "docx" => "docx",
        "odt" => "odt",
        "epub" => "epub",
        "tex" => "latex",
        "org" => "org",
        "wiki" | "mediawiki" => "mediawiki",
        "textile" => "textile",
        "opml" => "opml",
        "html" | "htm" => "html",
        "rst" => "rst",
        _ => "markdown",
    }
}

#[tauri::command]
pub async fn export_with_pandoc(request: PandocExportRequest) -> AppResult<ExportResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let pandoc = detect_pandoc_path(request.pandoc_path.as_deref())
            .ok_or_else(|| AppError::new("pandoc_not_found", "Pandoc was not found."))?;
        let (writer, filter_name, extension) =
            pandoc_target(&request.target, request.raw_target.as_deref())?;
        let path = match request.output_path.as_deref() {
            Some(path) => PathBuf::from(path),
            None => {
                let mut dialog = FileDialog::new()
                    .set_title("Export with Pandoc")
                    .set_file_name(format!("{}.{}", safe_file_stem(&request.title), extension));
                if extension == "txt" {
                    dialog = dialog.add_filter(filter_name, &["txt"]);
                } else {
                    dialog = dialog.add_filter(filter_name, &[extension]);
                }
                dialog
                    .save_file()
                    .ok_or_else(|| AppError::new("export_cancelled", "Export was cancelled."))?
            }
        };
        let input = tempfile::Builder::new()
            .prefix("inkstone-pandoc-")
            .suffix(".md")
            .tempfile()
            .map_err(|error| AppError::new("temporary_file_failed", error.to_string()))?;
        std::fs::write(input.path(), request.markdown.as_bytes())?;
        let mut command = Command::new(pandoc);
        command
            .arg(input.path())
            .arg("--from")
            .arg("gfm+footnotes+definition_lists+task_lists+tex_math_dollars")
            .arg("--to")
            .arg(if request.target == "custom" {
                request.raw_target.as_deref().unwrap_or(writer)
            } else {
                writer
            })
            .arg("--output")
            .arg(&path)
            .arg("--standalone");
        if let Some(source_path) = request.source_path.as_deref()
            && let Some(parent) = Path::new(source_path).parent()
        {
            command.arg("--resource-path").arg(parent);
        }
        if let Some(reference) = request
            .reference_doc
            .as_deref()
            .filter(|value| !value.is_empty())
        {
            command.arg("--reference-doc").arg(reference);
        }
        if let Some(engine) = request
            .pdf_engine
            .as_deref()
            .filter(|value| !value.is_empty())
        {
            command.arg("--pdf-engine").arg(engine);
        }
        command.args(request.extra_args);
        let output = command
            .output()
            .map_err(|error| AppError::new("pandoc_failed", error.to_string()))?;
        if !output.status.success() {
            return Err(AppError::new(
                "pandoc_failed",
                String::from_utf8_lossy(&output.stderr).trim().to_string(),
            ));
        }
        Ok(ExportResult {
            path: path.to_string_lossy().to_string(),
            format: request.target,
        })
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn import_with_pandoc(request: PandocImportRequest) -> AppResult<PandocImportResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let source = match request.path {
            Some(path) => PathBuf::from(path),
            None => FileDialog::new()
                .set_title("Import with Pandoc")
                .add_filter(
                    "Documents",
                    &[
                        "docx", "odt", "epub", "tex", "org", "wiki", "textile", "opml", "html",
                        "rst",
                    ],
                )
                .pick_file()
                .ok_or_else(|| AppError::new("import_cancelled", "Import was cancelled."))?,
        };
        let pandoc = detect_pandoc_path(request.pandoc_path.as_deref())
            .ok_or_else(|| AppError::new("pandoc_not_found", "Pandoc was not found."))?;
        let output = Command::new(pandoc)
            .arg(&source)
            .arg("--from")
            .arg(pandoc_reader(Some(&source)))
            .arg("--to")
            .arg("gfm+footnotes+definition_lists+task_lists+tex_math_dollars")
            .arg("--wrap=none")
            .output()
            .map_err(|error| AppError::new("pandoc_failed", error.to_string()))?;
        if !output.status.success() {
            return Err(AppError::new(
                "pandoc_failed",
                String::from_utf8_lossy(&output.stderr).trim().to_string(),
            ));
        }
        let title = source
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("Imported document")
            .to_string();
        Ok(PandocImportResult {
            path: source.to_string_lossy().to_string(),
            markdown: String::from_utf8_lossy(&output.stdout).to_string(),
            title,
        })
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

fn replace_export_variables(value: &str, variables: &[(&str, String)]) -> String {
    variables
        .iter()
        .fold(value.to_string(), |result, (name, replacement)| {
            result.replace(&format!("${{{name}}}"), replacement)
        })
}
#[tauri::command]
pub async fn run_custom_export(request: CustomExportRequest) -> AppResult<ExportResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let program = request.program.trim();
        if program.is_empty() {
            return Err(AppError::new(
                "invalid_custom_export",
                "A custom export executable is required.",
            ));
        }
        let output_path = PathBuf::from(request.output_path.trim());
        if output_path.as_os_str().is_empty() {
            return Err(AppError::new(
                "invalid_custom_export",
                "A custom export output path is required.",
            ));
        }
        if let Some(parent) = output_path.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent)?;
        }
        let mut temporary = None;
        let input_path = if let Some(path) = request
            .source_path
            .as_deref()
            .map(PathBuf::from)
            .filter(|path| path.is_file())
        {
            path
        } else {
            let file = tempfile::Builder::new()
                .prefix("inkstone-custom-export-")
                .suffix(".md")
                .tempfile()
                .map_err(|error| AppError::new("temporary_file_failed", error.to_string()))?;
            std::fs::write(file.path(), request.markdown.as_bytes())?;
            let path = file.path().to_path_buf();
            temporary = Some(file);
            path
        };
        let _keep_temporary = &temporary;
        let title = request.title;
        let name = output_path
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or(&title)
            .to_string();
        let directory = input_path
            .parent()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default();
        let variables = [
            ("input", input_path.to_string_lossy().to_string()),
            ("output", output_path.to_string_lossy().to_string()),
            ("title", title),
            ("name", name),
            ("dir", directory.clone()),
        ];
        let arguments: Vec<String> = request
            .args
            .iter()
            .map(|argument| replace_export_variables(argument, &variables))
            .collect();
        let mut command = Command::new(program);
        command.args(&arguments);
        if !directory.is_empty() {
            command.current_dir(&directory);
        }
        let output = command
            .output()
            .map_err(|error| AppError::new("custom_export_failed", error.to_string()))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stdout = String::from_utf8_lossy(&output.stdout);
            return Err(AppError::new(
                "custom_export_failed",
                format!("{}\n{}", stderr.trim(), stdout.trim())
                    .trim()
                    .to_string(),
            ));
        }
        if !output_path.is_file() {
            return Err(AppError::new(
                "custom_export_missing_output",
                format!("Custom export did not create {}", output_path.display()),
            ));
        }
        Ok(ExportResult {
            path: output_path.to_string_lossy().to_string(),
            format: "custom-command".to_string(),
        })
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_export_file_names() {
        assert_eq!(safe_file_stem("A/B:C*?"), "A-B-C--");
    }

    #[test]
    fn html_document_is_standalone_and_escapes_title() {
        let request = HtmlExportRequest {
            title: "A < B".to_string(),
            body_html: "<p>Body</p>".to_string(),
            standalone: true,
            include_styles: false,
            output_path: None,
        };
        let html = html_document(&request);
        assert!(html.contains("<!doctype html>"));
        assert!(html.contains("A &lt; B"));
        assert!(html.contains("<p>Body</p>"));
    }

    #[test]
    fn replaces_custom_export_variables_without_a_shell() {
        let variables = [
            ("input", "C:\\docs\\note.md".to_string()),
            ("output", "C:\\docs\\note.html".to_string()),
        ];
        assert_eq!(
            replace_export_variables("--input=${input} --output=${output}", &variables),
            "--input=C:\\docs\\note.md --output=C:\\docs\\note.html"
        );
    }

    #[test]
    fn maps_pandoc_targets() {
        assert_eq!(pandoc_target("docx", None).unwrap().0, "docx");
        assert_eq!(
            pandoc_target("custom", Some("markdown")).unwrap().0,
            "custom"
        );
        assert!(pandoc_target("unknown", None).is_err());
    }
}

#[tauri::command]
pub async fn export_image_data(request: ImageExportRequest) -> AppResult<ExportResult> {
    tauri::async_runtime::spawn_blocking(move || {
        let format = request.format.to_ascii_lowercase();
        let extension = match format.as_str() {
            "png" => "png",
            "jpeg" | "jpg" => "jpg",
            _ => {
                return Err(AppError::new(
                    "invalid_image_format",
                    "Unsupported image export format.",
                ));
            }
        };
        let encoded = request
            .data_url
            .split_once(',')
            .map(|(_, data)| data)
            .ok_or_else(|| AppError::new("invalid_image_data", "Image data is invalid."))?;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .map_err(|error| AppError::new("invalid_image_data", error.to_string()))?;
        if bytes.len() > 160 * 1024 * 1024 {
            return Err(AppError::new(
                "image_too_large",
                "Exported image is too large.",
            ));
        }
        let path = FileDialog::new()
            .set_title("Export image")
            .set_file_name(format!("{}.{}", safe_file_stem(&request.title), extension))
            .add_filter("Image", &[extension])
            .save_file()
            .ok_or_else(|| AppError::new("export_cancelled", "Export was cancelled."))?;
        write_atomic(&path, &bytes)?;
        Ok(ExportResult {
            path: path.to_string_lossy().to_string(),
            format: extension.to_string(),
        })
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}
