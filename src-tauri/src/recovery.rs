use crate::atomic_file::write_json_atomic;
use crate::encoding::{LineEnding, TextEncoding};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRecoveryDraft {
    pub document_key: String,
    pub title: String,
    pub source_path: Option<String>,
    pub text: String,
    pub encoding: TextEncoding,
    pub bom: bool,
    pub line_ending: LineEnding,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryDraft {
    pub id: String,
    pub title: String,
    pub source_path: Option<String>,
    pub text: String,
    pub encoding: TextEncoding,
    pub bom: bool,
    pub line_ending: LineEnding,
    pub created_ms: u64,
    pub updated_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryDraftSummary {
    pub id: String,
    pub title: String,
    pub source_path: Option<String>,
    pub preview: String,
    pub created_ms: u64,
    pub updated_ms: u64,
    pub characters: usize,
}

pub fn save_recovery_draft(
    recovery_dir: &Path,
    request: CreateRecoveryDraft,
) -> AppResult<RecoveryDraftSummary> {
    fs::create_dir_all(recovery_dir)?;
    let id = recovery_id(&request.document_key);
    let path = recovery_dir.join(format!("{id}.json"));
    let now = now_ms();
    let created_ms = read_recovery_file(&path)
        .map(|draft| draft.created_ms)
        .unwrap_or(now);
    let draft = RecoveryDraft {
        id: id.clone(),
        title: request.title,
        source_path: request.source_path,
        text: request.text,
        encoding: request.encoding,
        bom: request.bom,
        line_ending: request.line_ending,
        created_ms,
        updated_ms: now,
    };
    write_json_atomic(&path, &draft)?;
    Ok(summary(&draft))
}

pub fn list_recovery_drafts(recovery_dir: &Path) -> AppResult<Vec<RecoveryDraftSummary>> {
    if !recovery_dir.exists() {
        return Ok(Vec::new());
    }

    let mut drafts = Vec::new();
    for entry in fs::read_dir(recovery_dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        if let Some(draft) = read_recovery_file(&path) {
            drafts.push(summary(&draft));
        }
    }
    drafts.sort_by_key(|left| std::cmp::Reverse(left.updated_ms));
    Ok(drafts)
}

pub fn read_recovery_draft(recovery_dir: &Path, id: &str) -> AppResult<RecoveryDraft> {
    validate_id(id)?;
    let path = recovery_dir.join(format!("{id}.json"));
    read_recovery_file(&path)
        .ok_or_else(|| AppError::new("recovery_not_found", "Recovery draft no longer exists."))
}

pub fn discard_recovery_draft(recovery_dir: &Path, id: &str) -> AppResult<()> {
    validate_id(id)?;
    let path = recovery_dir.join(format!("{id}.json"));
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

fn read_recovery_file(path: &Path) -> Option<RecoveryDraft> {
    let bytes = fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn summary(draft: &RecoveryDraft) -> RecoveryDraftSummary {
    let preview = draft
        .text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("Empty recovery draft")
        .chars()
        .take(120)
        .collect::<String>();
    RecoveryDraftSummary {
        id: draft.id.clone(),
        title: draft.title.clone(),
        source_path: draft.source_path.clone(),
        preview,
        created_ms: draft.created_ms,
        updated_ms: draft.updated_ms,
        characters: draft.text.chars().count(),
    }
}

fn recovery_id(document_key: &str) -> String {
    let digest = Sha256::digest(document_key.as_bytes());
    hex::encode(&digest[..12])
}

fn validate_id(id: &str) -> AppResult<()> {
    if id.len() < 16 || !id.chars().all(|character| character.is_ascii_hexdigit()) {
        return Err(AppError::invalid_path("Invalid recovery draft id."));
    }
    Ok(())
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn request(text: &str) -> CreateRecoveryDraft {
        CreateRecoveryDraft {
            document_key: "untitled:1".to_string(),
            title: "Untitled".to_string(),
            source_path: None,
            text: text.to_string(),
            encoding: TextEncoding::Utf8,
            bom: false,
            line_ending: LineEnding::Lf,
        }
    }

    #[test]
    fn snapshots_read_and_discard() {
        let directory = tempdir().unwrap();
        let saved =
            save_recovery_draft(directory.path(), request("first line\nsecond line")).unwrap();
        let drafts = list_recovery_drafts(directory.path()).unwrap();
        assert_eq!(drafts.len(), 1);
        let loaded = read_recovery_draft(directory.path(), &saved.id).unwrap();
        assert_eq!(loaded.text, "first line\nsecond line");
        discard_recovery_draft(directory.path(), &saved.id).unwrap();
        assert!(list_recovery_drafts(directory.path()).unwrap().is_empty());
    }

    #[test]
    fn replacing_same_document_keeps_one_snapshot() {
        let directory = tempdir().unwrap();
        save_recovery_draft(directory.path(), request("first")).unwrap();
        save_recovery_draft(directory.path(), request("second")).unwrap();
        let drafts = list_recovery_drafts(directory.path()).unwrap();
        assert_eq!(drafts.len(), 1);
        assert_eq!(
            read_recovery_draft(directory.path(), &drafts[0].id)
                .unwrap()
                .text,
            "second"
        );
    }

    #[test]
    fn rejects_traversal_ids() {
        let directory = tempdir().unwrap();
        let error = read_recovery_draft(directory.path(), "../outside").unwrap_err();
        assert_eq!(error.code, "invalid_path");
    }
}
