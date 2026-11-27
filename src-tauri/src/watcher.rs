use crate::error::{AppError, AppResult};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceChangeEvent {
    pub root: String,
    pub kind: String,
    pub paths: Vec<String>,
}

pub fn create_workspace_watcher(app: AppHandle, root: String) -> AppResult<RecommendedWatcher> {
    let normalized_root = root.clone();
    let mut watcher = notify::recommended_watcher(move |result: notify::Result<notify::Event>| {
        let Ok(event) = result else { return };
        let payload = WorkspaceChangeEvent {
            root: normalized_root.clone(),
            kind: format!("{:?}", event.kind),
            paths: event
                .paths
                .iter()
                .map(|path| path.to_string_lossy().to_string())
                .collect(),
        };
        let _ = app.emit("inkstone://workspace-changed", payload);
    })
    .map_err(|error| AppError::new("watcher_create_failed", error.to_string()))?;

    watcher
        .watch(Path::new(&root), RecursiveMode::Recursive)
        .map_err(|error| AppError::new("watcher_failed", error.to_string()))?;
    Ok(watcher)
}
