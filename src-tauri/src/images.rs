use crate::error::{AppError, AppResult};
use rfd::FileDialog;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::Manager;

const MAX_IMAGE_BYTES: usize = 40 * 1024 * 1024;

#[derive(Debug, Default)]
pub struct ImageAssetRegistry {
    paths: Mutex<HashMap<String, PathBuf>>,
}

impl ImageAssetRegistry {
    pub fn register(&self, path: PathBuf) -> AppResult<String> {
        let digest = Sha256::digest(path.to_string_lossy().as_bytes());
        let token = hex::encode(digest);
        let mut guard = self.paths.lock().map_err(|_| {
            AppError::new(
                "asset_registry_poisoned",
                "Image asset registry is unavailable.",
            )
        })?;
        guard.insert(token.clone(), path);
        Ok(token)
    }

    pub fn resolve(&self, token: &str) -> Option<PathBuf> {
        self.paths.lock().ok()?.get(token).cloned()
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageImportFile {
    pub name: String,
    #[serde(default)]
    pub mime_type: String,
    pub data: Vec<u8>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageImportRequest {
    pub document_path: String,
    #[serde(default)]
    pub workspace_root: Option<String>,
    #[serde(default)]
    pub storage_mode: Option<String>,
    #[serde(default)]
    pub custom_folder: Option<String>,
    pub files: Vec<ImageImportFile>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedImage {
    pub asset_path: String,
    pub markdown_path: String,
    pub token_url: String,
}

fn image_extension(name: &str, mime_type: &str) -> Option<&'static str> {
    let extension = Path::new(name)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    match extension.as_str() {
        "png" => Some("png"),
        "jpg" | "jpeg" => Some("jpg"),
        "gif" => Some("gif"),
        "webp" => Some("webp"),
        "bmp" => Some("bmp"),
        "avif" => Some("avif"),
        "svg" => Some("svg"),
        _ => match mime_type.to_ascii_lowercase().as_str() {
            "image/png" => Some("png"),
            "image/jpeg" => Some("jpg"),
            "image/gif" => Some("gif"),
            "image/webp" => Some("webp"),
            "image/bmp" => Some("bmp"),
            "image/avif" => Some("avif"),
            "image/svg+xml" => Some("svg"),
            _ => None,
        },
    }
}

fn safe_stem(name: &str, fallback: &str) -> String {
    let stem = Path::new(name)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(fallback);
    let sanitized: String = stem
        .chars()
        .map(|character| {
            if character.is_alphanumeric() || matches!(character, '-' | '_') {
                character
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = sanitized.trim_matches('-').trim_matches('_');
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}

fn is_within(path: &Path, root: &Path) -> bool {
    path == root || path.starts_with(root)
}

pub fn resolve_image_path(
    source: &str,
    document_path: &Path,
    workspace_root: Option<&Path>,
) -> AppResult<PathBuf> {
    let source_path = PathBuf::from(source);
    let candidate = if source_path.is_absolute() {
        source_path
    } else {
        document_path
            .parent()
            .ok_or_else(|| AppError::invalid_path("Document path has no parent folder."))?
            .join(source_path)
    };
    let canonical = fs::canonicalize(&candidate).map_err(|error| {
        AppError::new(
            "image_not_found",
            format!("{}: {error}", candidate.display()),
        )
    })?;
    if !canonical.is_file() {
        return Err(AppError::invalid_path("Image source must be a file."));
    }

    let document_root = fs::canonicalize(
        document_path
            .parent()
            .ok_or_else(|| AppError::invalid_path("Document path has no parent folder."))?,
    )?;
    let workspace_allowed = workspace_root
        .and_then(|root| fs::canonicalize(root).ok())
        .is_some_and(|root| is_within(&canonical, &root));
    if !is_within(&canonical, &document_root) && !workspace_allowed {
        return Err(AppError::new(
            "image_outside_scope",
            "Image is outside the document workspace.",
        ));
    }
    Ok(canonical)
}

pub fn import_images(
    registry: &ImageAssetRegistry,
    request: ImageImportRequest,
) -> AppResult<Vec<ImportedImage>> {
    if request.files.is_empty() {
        return Err(AppError::new("no_images", "No images were provided."));
    }
    let document_path = PathBuf::from(&request.document_path);
    if !document_path.is_file() {
        return Err(AppError::invalid_path(
            "Save the document before inserting images.",
        ));
    }
    if let Some(workspace_root) = request.workspace_root.as_deref() {
        let workspace = fs::canonicalize(workspace_root)?;
        let document = fs::canonicalize(&document_path)?;
        if !is_within(&document, &workspace) {
            return Err(AppError::invalid_path(
                "Document is outside the selected workspace.",
            ));
        }
    }
    let document_parent = document_path
        .parent()
        .ok_or_else(|| AppError::invalid_path("Document path has no parent folder."))?;
    let assets_dir = match request.storage_mode.as_deref().unwrap_or("assets") {
        "sameFolder" => document_parent.to_path_buf(),
        "custom" => {
            let configured = request
                .custom_folder
                .as_deref()
                .filter(|value| !value.trim().is_empty())
                .ok_or_else(|| AppError::invalid_path("Custom image folder is not configured."))?;
            let folder = PathBuf::from(configured);
            if folder.is_absolute() {
                folder
            } else {
                document_parent.join(folder)
            }
        }
        _ => document_parent.join("assets"),
    };
    fs::create_dir_all(&assets_dir)?;
    let assets_dir = fs::canonicalize(&assets_dir)?;
    if let Some(workspace_root) = request.workspace_root.as_deref() {
        let workspace = fs::canonicalize(workspace_root)?;
        if !is_within(&assets_dir, &workspace) {
            return Err(AppError::invalid_path(
                "Image folder is outside the selected workspace.",
            ));
        }
    }

    let mut imported = Vec::with_capacity(request.files.len());
    for file in request.files {
        if file.data.is_empty() {
            continue;
        }
        if file.data.len() > MAX_IMAGE_BYTES {
            return Err(AppError::new(
                "image_too_large",
                format!(
                    "Image exceeds the {} MB limit.",
                    MAX_IMAGE_BYTES / 1024 / 1024
                ),
            ));
        }
        let extension = image_extension(&file.name, &file.mime_type)
            .ok_or_else(|| AppError::new("unsupported_image", "Unsupported image type."))?;
        let digest = Sha256::digest(&file.data);
        let hash = hex::encode(&digest[..4]);
        let stem = safe_stem(&file.name, "image");
        let file_name = format!("{stem}-{hash}.{extension}");
        let asset_path = assets_dir.join(&file_name);
        if !asset_path.exists() {
            let temporary = assets_dir.join(format!(".{file_name}.tmp"));
            fs::write(&temporary, &file.data)?;
            fs::rename(&temporary, &asset_path)?;
        }
        let token = registry.register(asset_path.clone())?;
        let canonical_parent = fs::canonicalize(document_parent)?;
        let markdown_path = pathdiff::diff_paths(&asset_path, canonical_parent)
            .unwrap_or_else(|| PathBuf::from(&file_name))
            .to_string_lossy()
            .replace('\\', "/");
        imported.push(ImportedImage {
            asset_path: asset_path.to_string_lossy().to_string(),
            markdown_path,
            token_url: format!("http://inkstone-asset.localhost/{token}"),
        });
    }
    if imported.is_empty() {
        return Err(AppError::new("no_images", "No valid images were provided."));
    }
    Ok(imported)
}

#[tauri::command]
pub fn resolve_image_asset(
    registry: tauri::State<'_, ImageAssetRegistry>,
    path: String,
    document_path: String,
    workspace_root: Option<String>,
) -> AppResult<String> {
    let resolved = resolve_image_path(
        &path,
        Path::new(&document_path),
        workspace_root.as_deref().map(Path::new),
    )?;
    let token = registry.register(resolved)?;
    Ok(format!("http://inkstone-asset.localhost/{token}"))
}

#[tauri::command]
pub fn open_image_source(
    source: String,
    document_path: String,
    workspace_root: Option<String>,
    reveal: bool,
) -> AppResult<()> {
    let lower = source.to_ascii_lowercase();
    if lower.starts_with("https://") || lower.starts_with("http://") {
        Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", &source])
            .spawn()
            .map_err(|error| AppError::new("image_open_failed", error.to_string()))?;
        return Ok(());
    }
    let path = resolve_image_path(
        &source,
        Path::new(&document_path),
        workspace_root.as_deref().map(Path::new),
    )?;
    let mut command = Command::new("explorer.exe");
    if reveal {
        command.arg("/select,").arg(&path);
    } else {
        command.arg(&path);
    }
    command
        .spawn()
        .map_err(|error| AppError::new("image_open_failed", error.to_string()))?;
    Ok(())
}

#[tauri::command]
pub fn delete_image_file(
    source: String,
    document_path: String,
    workspace_root: Option<String>,
) -> AppResult<()> {
    let path = resolve_image_path(
        &source,
        Path::new(&document_path),
        workspace_root.as_deref().map(Path::new),
    )?;
    trash::delete(&path).map_err(|error| AppError::new("recycle_failed", error.to_string()))?;
    Ok(())
}

#[tauri::command]
pub fn import_image_assets(
    registry: tauri::State<'_, ImageAssetRegistry>,
    request: ImageImportRequest,
) -> AppResult<Vec<ImportedImage>> {
    import_images(&registry, request)
}

pub fn mime_type_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn imports_unique_asset_and_builds_markdown_path() {
        let directory = tempdir().unwrap();
        let document = directory.path().join("note.md");
        fs::write(&document, "# Note").unwrap();
        let registry = ImageAssetRegistry::default();
        let result = import_images(
            &registry,
            ImageImportRequest {
                document_path: document.to_string_lossy().to_string(),
                workspace_root: Some(directory.path().to_string_lossy().to_string()),
                storage_mode: None,
                custom_folder: None,
                files: vec![ImageImportFile {
                    name: "Pasted Image.PNG".to_string(),
                    mime_type: "image/png".to_string(),
                    data: vec![137, 80, 78, 71],
                }],
            },
        )
        .unwrap();
        assert_eq!(result.len(), 1);
        assert!(
            result[0].markdown_path.starts_with("assets/Pasted-Image-"),
            "{}",
            result[0].markdown_path
        );
        assert!(Path::new(&result[0].asset_path).is_file());
    }

    #[test]
    fn rejects_images_outside_scope() {
        let directory = tempdir().unwrap();
        let document = directory.path().join("note.md");
        let image = directory.path().join("outside.png");
        fs::write(&document, "# Note").unwrap();
        fs::write(&image, [137, 80, 78, 71]).unwrap();
        let nested = directory.path().join("docs");
        fs::create_dir(&nested).unwrap();
        let nested_document = nested.join("nested.md");
        fs::write(&nested_document, "# Nested").unwrap();
        let error =
            resolve_image_path(&image.to_string_lossy(), &nested_document, None).unwrap_err();
        assert_eq!(error.code, "image_outside_scope");
    }
}

#[tauri::command]
pub async fn pick_image_assets(
    app: tauri::AppHandle,
    document_path: String,
    workspace_root: Option<String>,
    storage_mode: Option<String>,
    custom_folder: Option<String>,
) -> AppResult<Vec<ImportedImage>> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = FileDialog::new()
            .set_title("Insert images")
            .add_filter(
                "Images",
                &["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"],
            )
            .pick_files()
            .unwrap_or_default();
        if picked.is_empty() {
            return Ok(Vec::new());
        }
        let files = picked
            .into_iter()
            .map(|path| {
                let data = fs::read(&path)?;
                Ok(ImageImportFile {
                    name: path
                        .file_name()
                        .and_then(|value| value.to_str())
                        .unwrap_or("image")
                        .to_string(),
                    mime_type: mime_type_for_path(&path).to_string(),
                    data,
                })
            })
            .collect::<AppResult<Vec<_>>>()?;
        let registry = app.state::<ImageAssetRegistry>();
        import_images(
            &registry,
            ImageImportRequest {
                storage_mode,
                custom_folder,
                document_path,
                workspace_root,
                files,
            },
        )
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImagePathImportRequest {
    pub document_path: String,
    pub workspace_root: Option<String>,
    #[serde(default)]
    pub storage_mode: Option<String>,
    #[serde(default)]
    pub custom_folder: Option<String>,
    pub sources: Vec<String>,
    #[serde(default)]
    pub move_source: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImagePathImportResult {
    pub source: String,
    pub imported: ImportedImage,
}

#[tauri::command]
pub fn import_image_paths(
    registry: tauri::State<'_, ImageAssetRegistry>,
    request: ImagePathImportRequest,
) -> AppResult<Vec<ImagePathImportResult>> {
    let document_path = Path::new(&request.document_path);
    if !document_path.is_file() {
        return Err(AppError::invalid_path(
            "Save the document before importing images.",
        ));
    }
    let workspace_root = request.workspace_root.as_deref().map(Path::new);
    let mut results = Vec::with_capacity(request.sources.len());
    for source in request.sources {
        let path = resolve_image_path(&source, document_path, workspace_root)?;
        let data = fs::read(&path)?;
        let file = ImageImportFile {
            name: path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("image")
                .to_string(),
            mime_type: mime_type_for_path(&path).to_string(),
            data,
        };
        let imported = import_images(
            &registry,
            ImageImportRequest {
                document_path: request.document_path.clone(),
                workspace_root: request.workspace_root.clone(),
                storage_mode: request.storage_mode.clone(),
                custom_folder: request.custom_folder.clone(),
                files: vec![file],
            },
        )?
        .into_iter()
        .next()
        .ok_or_else(|| AppError::new("no_images", "Image could not be imported."))?;
        if request.move_source {
            let destination = PathBuf::from(&imported.asset_path);
            if path != destination {
                trash::delete(&path)
                    .map_err(|error| AppError::new("recycle_failed", error.to_string()))?;
            }
        }
        results.push(ImagePathImportResult { source, imported });
    }
    Ok(results)
}
