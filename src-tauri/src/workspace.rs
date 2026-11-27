use crate::error::{AppError, AppResult};
use crate::paths::path_string;
use natord::compare_ignore_case;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use walkdir::{DirEntry, WalkDir};

const MAX_WORKSPACE_ENTRIES: usize = 50_000;
const MAX_WORKSPACE_DEPTH: usize = 64;
const SKIPPED_DIRECTORIES: &[&str] = &[
    ".git",
    ".svn",
    ".hg",
    "node_modules",
    "target",
    "dist",
    ".godot",
    "__pycache__",
    ".idea",
    ".vscode",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceEntry {
    pub path: String,
    pub name: String,
    pub relative_path: String,
    pub parent_relative_path: String,
    pub is_directory: bool,
    pub is_markdown: bool,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    pub root: String,
    pub name: String,
    pub entries: Vec<WorkspaceEntry>,
    pub file_count: usize,
    pub directory_count: usize,
    pub truncated: bool,
}

pub fn open_workspace_folder(path: &Path) -> AppResult<WorkspaceSnapshot> {
    let canonical = fs::canonicalize(path)?;
    if !canonical.is_dir() {
        return Err(AppError::invalid_path(format!(
            "Workspace path is not a directory: {}",
            canonical.display()
        )));
    }
    scan_workspace(&canonical)
}

pub fn scan_workspace(root: &Path) -> AppResult<WorkspaceSnapshot> {
    let canonical = fs::canonicalize(root)?;
    if !canonical.is_dir() {
        return Err(AppError::invalid_path(
            "Workspace root must be a directory.",
        ));
    }

    let mut entries = Vec::new();
    let mut file_count = 0usize;
    let mut directory_count = 0usize;
    let mut truncated = false;

    for item in WalkDir::new(&canonical)
        .follow_links(false)
        .max_depth(MAX_WORKSPACE_DEPTH)
        .into_iter()
        .filter_entry(include_entry)
    {
        let item = match item {
            Ok(item) => item,
            Err(_) => continue,
        };
        if item.path() == canonical {
            continue;
        }
        if entries.len() >= MAX_WORKSPACE_ENTRIES {
            truncated = true;
            break;
        }

        let metadata = match item.metadata() {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        let relative = match item.path().strip_prefix(&canonical) {
            Ok(relative) => relative,
            Err(_) => continue,
        };
        let relative_path = normalized_relative(relative);
        let parent_relative_path = relative
            .parent()
            .map(normalized_relative)
            .unwrap_or_default();
        let is_directory = metadata.is_dir();
        if is_directory {
            directory_count += 1;
        } else if metadata.is_file() {
            file_count += 1;
        } else {
            continue;
        }

        let name = item.file_name().to_string_lossy().into_owned();
        entries.push(WorkspaceEntry {
            path: path_string(item.path()),
            name: name.clone(),
            relative_path,
            parent_relative_path,
            is_directory,
            is_markdown: !is_directory && is_markdown_name(&name),
            size_bytes: metadata.len(),
            modified_ms: modified_ms(&metadata),
        });
    }

    entries.sort_by(|left, right| {
        right
            .is_directory
            .cmp(&left.is_directory)
            .then_with(|| compare_ignore_case(&left.relative_path, &right.relative_path))
    });

    let name = canonical
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| path_string(&canonical));

    Ok(WorkspaceSnapshot {
        root: path_string(&canonical),
        name,
        entries,
        file_count,
        directory_count,
        truncated,
    })
}

pub fn create_workspace_entry(
    root: &Path,
    parent_relative: &str,
    name: &str,
    is_directory: bool,
) -> AppResult<WorkspaceSnapshot> {
    let root = canonical_root(root)?;
    validate_entry_name(name)?;
    let parent = relative_directory(&root, parent_relative)?;
    let target = parent.join(name);
    if target.exists() {
        return Err(AppError::new(
            "already_exists",
            format!("An item named {name} already exists."),
        ));
    }
    if is_directory {
        fs::create_dir(&target)?;
    } else {
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)?;
    }
    scan_workspace(&root)
}

pub fn rename_workspace_entry(
    root: &Path,
    path: &str,
    new_name: &str,
) -> AppResult<WorkspaceSnapshot> {
    let root = canonical_root(root)?;
    validate_entry_name(new_name)?;
    let source = safe_existing_path(&root, Path::new(path))?;
    if source == root {
        return Err(AppError::invalid_path(
            "The workspace root cannot be renamed.",
        ));
    }
    let parent = source
        .parent()
        .ok_or_else(|| AppError::invalid_path("Source item has no parent directory."))?;
    let target = parent.join(new_name);
    if target.exists() {
        return Err(AppError::new(
            "already_exists",
            format!("An item named {new_name} already exists."),
        ));
    }
    fs::rename(source, target)?;
    scan_workspace(&root)
}

pub fn duplicate_workspace_entry(root: &Path, path: &str) -> AppResult<WorkspaceSnapshot> {
    let root = canonical_root(root)?;
    let source = safe_existing_path(&root, Path::new(path))?;
    if source == root {
        return Err(AppError::invalid_path(
            "The workspace root cannot be duplicated.",
        ));
    }
    let parent = source
        .parent()
        .ok_or_else(|| AppError::invalid_path("Source item has no parent directory."))?;
    let file_name = source
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .ok_or_else(|| AppError::invalid_path("Source item has no file name."))?;
    let target = unique_copy_path(parent, &file_name, source.is_dir());
    if source.is_dir() {
        copy_directory(&source, &target)?;
    } else {
        fs::copy(&source, &target)?;
    }
    scan_workspace(&root)
}

pub fn delete_workspace_entry(root: &Path, path: &str) -> AppResult<WorkspaceSnapshot> {
    let root = canonical_root(root)?;
    let target = safe_existing_path(&root, Path::new(path))?;
    if target == root {
        return Err(AppError::invalid_path(
            "The workspace root cannot be deleted.",
        ));
    }
    trash::delete(&target).map_err(|error| AppError::new("recycle_failed", error.to_string()))?;
    scan_workspace(&root)
}

fn canonical_root(root: &Path) -> AppResult<PathBuf> {
    let canonical = fs::canonicalize(root)?;
    if !canonical.is_dir() {
        return Err(AppError::invalid_path(
            "Workspace root must be a directory.",
        ));
    }
    Ok(canonical)
}

fn safe_existing_path(root: &Path, path: &Path) -> AppResult<PathBuf> {
    let canonical = fs::canonicalize(path)?;
    if !canonical.starts_with(root) {
        return Err(AppError::invalid_path(
            "The requested path is outside the current workspace.",
        ));
    }
    Ok(canonical)
}

fn relative_directory(root: &Path, relative: &str) -> AppResult<PathBuf> {
    let candidate = if relative.trim().is_empty() {
        root.to_path_buf()
    } else {
        root.join(relative)
    };
    let canonical = fs::canonicalize(&candidate)?;
    if !canonical.starts_with(root) || !canonical.is_dir() {
        return Err(AppError::invalid_path(
            "The destination directory is outside the current workspace.",
        ));
    }
    Ok(canonical)
}

fn validate_entry_name(name: &str) -> AppResult<()> {
    let trimmed = name.trim();
    let invalid_character = trimmed.chars().any(|character| {
        matches!(
            character,
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'
        )
    });
    let reserved_stem = trimmed
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let reserved = matches!(reserved_stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || reserved_stem.strip_prefix("COM").is_some_and(|value| {
            matches!(value, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9")
        })
        || reserved_stem.strip_prefix("LPT").is_some_and(|value| {
            matches!(value, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9")
        });
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || invalid_character
        || reserved
        || trimmed.ends_with('.')
        || trimmed.ends_with(' ')
    {
        return Err(AppError::invalid_path(
            "The file or folder name is invalid.",
        ));
    }
    Ok(())
}

fn unique_copy_path(parent: &Path, file_name: &str, is_directory: bool) -> PathBuf {
    let source = Path::new(file_name);
    let (stem, extension) = if is_directory {
        (file_name.to_string(), String::new())
    } else {
        (
            source
                .file_stem()
                .map(|value| value.to_string_lossy().into_owned())
                .unwrap_or_else(|| file_name.to_string()),
            source
                .extension()
                .map(|value| format!(".{}", value.to_string_lossy()))
                .unwrap_or_default(),
        )
    };

    for sequence in 1..=10_000 {
        let suffix = if sequence == 1 {
            " copy".to_string()
        } else {
            format!(" copy {sequence}")
        };
        let candidate = parent.join(format!("{stem}{suffix}{extension}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{stem} copy {}{extension}", timestamp_millis()))
}

fn copy_directory(source: &Path, target: &Path) -> AppResult<()> {
    fs::create_dir(target)?;
    for item in fs::read_dir(source)? {
        let item = item?;
        let source_item = item.path();
        let target_item = target.join(item.file_name());
        if source_item.is_dir() {
            copy_directory(&source_item, &target_item)?;
        } else if source_item.is_file() {
            fs::copy(&source_item, &target_item)?;
        }
    }
    Ok(())
}

fn include_entry(entry: &DirEntry) -> bool {
    if !entry.file_type().is_dir() {
        return true;
    }
    let name = entry.file_name().to_string_lossy();
    !SKIPPED_DIRECTORIES
        .iter()
        .any(|skipped| name.eq_ignore_ascii_case(skipped))
}

fn normalized_relative(path: &Path) -> String {
    path.components()
        .map(|component| component.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

fn is_markdown_name(name: &str) -> bool {
    matches!(
        Path::new(name)
            .extension()
            .map(|value| value.to_string_lossy().to_ascii_lowercase())
            .as_deref(),
        Some("md" | "markdown" | "mdown" | "mkd" | "mdx" | "txt" | "text")
    )
}

fn modified_ms(metadata: &fs::Metadata) -> u64 {
    metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_else(timestamp_millis)
}

fn timestamp_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn scans_and_skips_heavy_directories() {
        let directory = tempdir().unwrap();
        fs::create_dir(directory.path().join("notes")).unwrap();
        fs::write(directory.path().join("notes").join("one.md"), "# One").unwrap();
        fs::create_dir(directory.path().join("node_modules")).unwrap();
        fs::write(
            directory.path().join("node_modules").join("ignored.md"),
            "# Ignored",
        )
        .unwrap();

        let snapshot = scan_workspace(directory.path()).unwrap();
        assert_eq!(snapshot.file_count, 1);
        assert!(
            snapshot
                .entries
                .iter()
                .any(|entry| entry.relative_path == "notes/one.md")
        );
        assert!(
            !snapshot
                .entries
                .iter()
                .any(|entry| entry.relative_path.contains("node_modules"))
        );
    }

    #[test]
    fn creates_renames_and_duplicates_files() {
        let directory = tempdir().unwrap();
        create_workspace_entry(directory.path(), "", "note.md", false).unwrap();
        let snapshot = rename_workspace_entry(
            directory.path(),
            &path_string(&directory.path().join("note.md")),
            "renamed.md",
        )
        .unwrap();
        assert!(
            snapshot
                .entries
                .iter()
                .any(|entry| entry.name == "renamed.md")
        );

        let snapshot = duplicate_workspace_entry(
            directory.path(),
            &path_string(&directory.path().join("renamed.md")),
        )
        .unwrap();
        assert!(
            snapshot
                .entries
                .iter()
                .any(|entry| entry.name == "renamed copy.md")
        );
    }

    #[test]
    fn rejects_paths_outside_workspace() {
        let workspace = tempdir().unwrap();
        let outside = tempdir().unwrap();
        let file = outside.path().join("outside.md");
        fs::write(&file, "outside").unwrap();
        let error = delete_workspace_entry(workspace.path(), &path_string(&file)).unwrap_err();
        assert_eq!(error.code, "invalid_path");
    }

    #[test]
    fn rejects_invalid_names() {
        assert_eq!(
            validate_entry_name("../escape").unwrap_err().code,
            "invalid_path"
        );
        assert_eq!(validate_entry_name("CON").unwrap_err().code, "invalid_path");
    }
}
