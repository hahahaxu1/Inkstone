use crate::atomic_file::write_json_atomic;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionDocumentState {
    pub path: String,
    pub live_cursor: Option<usize>,
    pub source_cursor: Option<usize>,
    pub scroll_top: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionSnapshot {
    pub open_paths: Vec<String>,
    pub active_path: Option<String>,
    pub workspace_root: Option<String>,
    pub editor_mode: String,
    pub editor_access_mode: String,
    pub sidebar_visible: bool,
    pub documents: Vec<SessionDocumentState>,
}

impl SessionSnapshot {
    pub fn normalized(mut self) -> Self {
        self.open_paths.retain(|path| !path.trim().is_empty());
        self.open_paths.dedup();
        self.documents
            .retain(|document| !document.path.trim().is_empty());
        let mut seen = std::collections::HashSet::new();
        self.documents
            .retain(|document| seen.insert(document.path.clone()));
        if self.editor_mode != "source" {
            self.editor_mode = "live".to_string();
        }
        if self.editor_access_mode != "readonly" {
            self.editor_access_mode = "edit".to_string();
        }
        if self
            .active_path
            .as_ref()
            .is_some_and(|active| !self.open_paths.contains(active))
        {
            self.active_path = self.open_paths.first().cloned();
        }
        self
    }
}

pub fn load_session(path: &Path) -> AppResult<Option<SessionSnapshot>> {
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(path)?;
    let session = serde_json::from_slice::<SessionSnapshot>(&bytes)
        .map_err(|error| AppError::new("invalid_session", error.to_string()))?;
    Ok(Some(session.normalized()))
}

pub fn save_session(path: &Path, session: &SessionSnapshot) -> AppResult<()> {
    write_json_atomic(path, &session.clone().normalized())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn session_round_trips_and_normalizes() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("session.json");
        let session = SessionSnapshot {
            open_paths: vec!["a.md".to_string(), "a.md".to_string()],
            active_path: Some("missing.md".to_string()),
            workspace_root: Some("D:/notes".to_string()),
            editor_mode: "unexpected".to_string(),
            editor_access_mode: "unexpected".to_string(),
            sidebar_visible: true,
            documents: Vec::new(),
        };
        save_session(&path, &session).unwrap();
        let loaded = load_session(&path).unwrap().unwrap();
        assert_eq!(loaded.open_paths, vec!["a.md"]);
        assert_eq!(loaded.active_path.as_deref(), Some("a.md"));
        assert_eq!(loaded.editor_mode, "live");
        assert_eq!(loaded.editor_access_mode, "edit");
    }
}
