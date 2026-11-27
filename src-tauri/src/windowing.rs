use crate::error::{AppError, AppResult};
use percent_encoding::{NON_ALPHANUMERIC, utf8_percent_encode};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

static WINDOW_SEQUENCE: AtomicU64 = AtomicU64::new(1);

pub fn create_editor_window(
    app: &AppHandle,
    initial_path: Option<&Path>,
) -> AppResult<WebviewWindow> {
    let sequence = WINDOW_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let label = format!("editor-{sequence}");
    let url = initial_path
        .map(|path| {
            let path = path.to_string_lossy();
            let encoded = utf8_percent_encode(&path, NON_ALPHANUMERIC).to_string();
            WebviewUrl::App(format!("index.html?open={encoded}").into())
        })
        .unwrap_or_else(|| WebviewUrl::App("index.html".into()));

    WebviewWindowBuilder::new(app, label, url)
        .title("Inkstone")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1024.0, 720.0)
        .decorations(false)
        .center()
        .build()
        .map_err(|error| AppError::new("window_create_failed", error.to_string()))
}

#[tauri::command]
pub async fn new_window(app: AppHandle) -> AppResult<()> {
    create_editor_window(&app, None).map(|_| ())
}
