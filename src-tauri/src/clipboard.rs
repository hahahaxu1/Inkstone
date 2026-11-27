use crate::error::{AppError, AppResult};
use crate::images::resolve_image_path;
use arboard::{Clipboard, ImageData};
use std::borrow::Cow;
use std::path::Path;

#[tauri::command]
pub async fn copy_image_to_clipboard(
    source: String,
    document_path: String,
    workspace_root: Option<String>,
) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = resolve_image_path(
            &source,
            Path::new(&document_path),
            workspace_root.as_deref().map(Path::new),
        )?;
        let image = image::open(&path)
            .map_err(|error| AppError::new("image_decode_failed", error.to_string()))?
            .to_rgba8();
        let (width, height) = image.dimensions();
        let mut clipboard = Clipboard::new()
            .map_err(|error| AppError::new("clipboard_unavailable", error.to_string()))?;
        clipboard
            .set_image(ImageData {
                width: width as usize,
                height: height as usize,
                bytes: Cow::Owned(image.into_raw()),
            })
            .map_err(|error| AppError::new("clipboard_image_failed", error.to_string()))?;
        Ok(())
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}
