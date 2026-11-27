use crate::atomic_file::write_atomic;
use crate::encoding::{LineEnding, TextEncoding, decode_bytes, encode_text, revision_for_bytes};
use crate::error::{AppError, AppResult};
use crate::paths::path_string;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSnapshot {
    pub path: String,
    pub name: String,
    pub text: String,
    pub encoding: TextEncoding,
    pub bom: bool,
    pub line_ending: LineEnding,
    pub revision: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub read_only: bool,
    pub had_decode_errors: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDocumentRequest {
    pub path: Option<String>,
    pub title: String,
    pub text: String,
    pub encoding: TextEncoding,
    pub bom: bool,
    pub line_ending: LineEnding,
    pub expected_revision: Option<String>,
    #[serde(default)]
    pub save_as: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDocumentResult {
    pub path: String,
    pub name: String,
    pub revision: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub encoding: TextEncoding,
    pub bom: bool,
    pub line_ending: LineEnding,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentStatus {
    pub path: String,
    pub revision: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub read_only: bool,
}

pub fn document_status(path: &Path) -> AppResult<DocumentStatus> {
    let canonical = fs::canonicalize(path)?;
    let bytes = fs::read(&canonical)?;
    let metadata = fs::metadata(&canonical)?;
    Ok(DocumentStatus {
        path: path_string(&canonical),
        revision: revision_for_bytes(&bytes),
        size_bytes: metadata.len(),
        modified_ms: modified_ms(&metadata),
        read_only: metadata.permissions().readonly(),
    })
}

pub fn read_document(path: &Path) -> AppResult<DocumentSnapshot> {
    if !path.is_file() {
        return Err(AppError::new(
            "not_found",
            format!("File not found: {}", path.display()),
        ));
    }

    let canonical = fs::canonicalize(path)?;
    let bytes = fs::read(&canonical)?;
    let metadata = fs::metadata(&canonical)?;
    let decoded = decode_bytes(&bytes);

    Ok(DocumentSnapshot {
        path: path_string(&canonical),
        name: canonical
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "Untitled.md".to_string()),
        text: decoded.text,
        encoding: decoded.encoding,
        bom: decoded.bom,
        line_ending: decoded.line_ending,
        revision: revision_for_bytes(&bytes),
        size_bytes: metadata.len(),
        modified_ms: modified_ms(&metadata),
        read_only: metadata.permissions().readonly(),
        had_decode_errors: decoded.had_decode_errors,
    })
}

pub fn write_document(path: &Path, request: &SaveDocumentRequest) -> AppResult<SaveDocumentResult> {
    if path.as_os_str().is_empty() {
        return Err(AppError::invalid_path("A destination path is required."));
    }

    if let Some(expected) = request.expected_revision.as_deref()
        && path.exists()
    {
        let current = fs::read(path)?;
        let actual = revision_for_bytes(&current);
        if actual != expected {
            return Err(AppError::conflict(
                "The file changed on disk after it was opened. Reload it before saving.",
            ));
        }
    }

    let bytes = encode_text(
        &request.text,
        request.encoding,
        request.bom,
        request.line_ending,
    )?;
    write_atomic(path, &bytes)?;

    let canonical = fs::canonicalize(path)?;
    let metadata = fs::metadata(&canonical)?;
    Ok(SaveDocumentResult {
        path: path_string(&canonical),
        name: canonical
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| request.title.clone()),
        revision: revision_for_bytes(&bytes),
        size_bytes: metadata.len(),
        modified_ms: modified_ms(&metadata),
        encoding: request.encoding,
        bom: request.bom,
        line_ending: request.line_ending,
    })
}

pub fn suggested_file_name(title: &str, extension: &str) -> String {
    let mut stem = title
        .trim()
        .chars()
        .map(|character| match character {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            '\r' | '\n' | '\t' => ' ',
            other => other,
        })
        .collect::<String>();
    stem = stem.split_whitespace().collect::<Vec<_>>().join(" ");
    if stem.is_empty() || stem == "Untitled" || stem == "未命名" {
        stem = "Untitled".to_string();
    }
    format!("{stem}.{}", extension.trim_start_matches('.'))
}

fn modified_ms(metadata: &fs::Metadata) -> u64 {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
        })
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn saves_crlf_and_reopens() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("fixture.md");
        let request = SaveDocumentRequest {
            path: Some(path_string(&path)),
            title: "Fixture".to_string(),
            text: "one\ntwo\n".to_string(),
            encoding: TextEncoding::Utf8,
            bom: false,
            line_ending: LineEnding::Crlf,
            expected_revision: None,
            save_as: false,
        };
        let result = write_document(&path, &request).unwrap();
        assert_eq!(result.line_ending, LineEnding::Crlf);
        let snapshot = read_document(&path).unwrap();
        assert_eq!(snapshot.text, "one\ntwo\n");
        assert_eq!(snapshot.line_ending, LineEnding::Crlf);
    }

    #[test]
    fn rejects_stale_revision() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("fixture.md");
        fs::write(&path, b"initial\n").unwrap();
        let request = SaveDocumentRequest {
            path: Some(path_string(&path)),
            title: "Fixture".to_string(),
            text: "changed\n".to_string(),
            encoding: TextEncoding::Utf8,
            bom: false,
            line_ending: LineEnding::Lf,
            expected_revision: Some("sha256:not-the-current-revision".to_string()),
            save_as: false,
        };
        let error = write_document(&path, &request).unwrap_err();
        assert_eq!(error.code, "document_conflict");
        assert_eq!(fs::read_to_string(&path).unwrap(), "initial\n");
    }

    #[test]
    fn sanitizes_suggested_file_name() {
        assert_eq!(suggested_file_name("a:b/c?", "md"), "a-b-c-.md");
    }
}
