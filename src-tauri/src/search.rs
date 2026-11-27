use crate::error::{AppError, AppResult};
use crate::paths::path_string;
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter};
use walkdir::{DirEntry, WalkDir};

const SEARCH_BATCH_SIZE: usize = 24;
const MAX_SEARCH_FILE_BYTES: u64 = 2 * 1024 * 1024;
const SEARCH_MAX_RESULTS: usize = 5_000;
const SKIPPED_SEARCH_DIRECTORIES: &[&str] = &[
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

static SEARCH_SEQUENCE: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchRequest {
    pub root: String,
    pub query: String,
    #[serde(default)]
    pub case_sensitive: bool,
    #[serde(default)]
    pub whole_word: bool,
    #[serde(default)]
    pub regex: bool,
    #[serde(default = "default_max_results")]
    pub max_results: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchResult {
    pub path: String,
    pub name: String,
    pub relative_path: String,
    pub line_number: usize,
    pub column_number: usize,
    pub preview: String,
    pub matched_text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchBatch {
    pub search_id: String,
    pub results: Vec<WorkspaceSearchResult>,
    pub done: bool,
    pub error: Option<AppError>,
}

#[derive(Debug)]
enum Matcher {
    Regex(Regex),
    Literal {
        needle: String,
        case_sensitive: bool,
    },
}

impl Matcher {
    fn build(request: &WorkspaceSearchRequest) -> AppResult<Self> {
        let query = request.query.trim();
        if query.is_empty() {
            return Err(AppError::new(
                "invalid_search",
                "Search text cannot be empty.",
            ));
        }
        if request.regex || request.whole_word {
            let expression = if request.regex {
                query.to_string()
            } else {
                regex::escape(query)
            };
            let expression = if request.whole_word {
                format!(r"\b(?:{expression})\b")
            } else {
                expression
            };
            let regex = RegexBuilder::new(&expression)
                .case_insensitive(!request.case_sensitive)
                .build()
                .map_err(|error| AppError::new("invalid_regex", error.to_string()))?;
            Ok(Self::Regex(regex))
        } else {
            Ok(Self::Literal {
                needle: if request.case_sensitive {
                    query.to_string()
                } else {
                    query.to_lowercase()
                },
                case_sensitive: request.case_sensitive,
            })
        }
    }

    fn find<'a>(&'a self, line: &'a str) -> Option<(usize, usize)> {
        match self {
            Self::Regex(regex) => regex.find(line).map(|value| (value.start(), value.end())),
            Self::Literal {
                needle,
                case_sensitive,
            } => {
                if *case_sensitive {
                    line.find(needle).map(|start| (start, start + needle.len()))
                } else {
                    line.to_lowercase()
                        .find(needle)
                        .map(|start| (start, start + needle.len()))
                }
            }
        }
    }
}

pub fn start_workspace_search(
    app: AppHandle,
    request: WorkspaceSearchRequest,
) -> AppResult<String> {
    let matcher = Matcher::build(&request)?;
    let root = fs::canonicalize(&request.root)?;
    if !root.is_dir() {
        return Err(AppError::invalid_path("Search root must be a directory."));
    }
    let max_results = request.max_results.clamp(1, SEARCH_MAX_RESULTS);
    let search_id = format!(
        "search-{}-{}",
        std::process::id(),
        SEARCH_SEQUENCE.fetch_add(1, Ordering::Relaxed)
    );
    let event_search_id = search_id.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let mut batch = Vec::with_capacity(SEARCH_BATCH_SIZE);
        let mut emitted = 0usize;
        let files = WalkDir::new(&root)
            .follow_links(false)
            .into_iter()
            .filter_entry(include_search_entry)
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_file())
            .filter(|entry| is_searchable_file(entry.path()))
            .map(|entry| entry.into_path());

        for path in files {
            if emitted >= max_results {
                break;
            }
            let results = match search_file(&root, &path, &matcher, max_results - emitted) {
                Ok(results) => results,
                Err(_) => continue,
            };
            for result in results {
                batch.push(result);
                emitted += 1;
                if batch.len() >= SEARCH_BATCH_SIZE || emitted >= max_results {
                    let _ = app.emit(
                        "inkstone://search-batch",
                        WorkspaceSearchBatch {
                            search_id: event_search_id.clone(),
                            results: std::mem::take(&mut batch),
                            done: emitted >= max_results,
                            error: None,
                        },
                    );
                    if emitted >= max_results {
                        break;
                    }
                }
            }
        }

        if emitted < max_results {
            let _ = app.emit(
                "inkstone://search-batch",
                WorkspaceSearchBatch {
                    search_id: event_search_id,
                    results: batch,
                    done: true,
                    error: None,
                },
            );
        }
    });

    Ok(search_id)
}
fn search_file(
    root: &Path,
    path: &Path,
    matcher: &Matcher,
    limit: usize,
) -> AppResult<Vec<WorkspaceSearchResult>> {
    let metadata = fs::metadata(path)?;
    if metadata.len() == 0 || metadata.len() > MAX_SEARCH_FILE_BYTES {
        return Ok(Vec::new());
    }
    let bytes = fs::read(path)?;
    if bytes.iter().take(8192).any(|byte| *byte == 0) {
        return Ok(Vec::new());
    }
    let text = String::from_utf8_lossy(&bytes);
    let relative = path.strip_prefix(root).unwrap_or(path);
    let relative_path = normalized_relative(relative);
    let name = path
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| relative_path.clone());
    let mut results = Vec::new();

    for (index, line) in text.lines().enumerate() {
        if results.len() >= limit {
            break;
        }
        let Some((start, end)) = matcher.find(line) else {
            continue;
        };
        let preview = search_preview(line);
        results.push(WorkspaceSearchResult {
            path: path_string(path),
            name: name.clone(),
            relative_path: relative_path.clone(),
            line_number: index + 1,
            column_number: line[..start].chars().count() + 1,
            preview,
            matched_text: line[start..end].to_string(),
        });
    }
    Ok(results)
}

fn include_search_entry(entry: &DirEntry) -> bool {
    if !entry.file_type().is_dir() {
        return true;
    }
    let name = entry.file_name().to_string_lossy();
    !SKIPPED_SEARCH_DIRECTORIES
        .iter()
        .any(|skipped| name.eq_ignore_ascii_case(skipped))
}

fn is_searchable_file(path: &Path) -> bool {
    matches!(
        path.extension()
            .map(|value| value.to_string_lossy().to_ascii_lowercase())
            .as_deref(),
        Some(
            "md" | "markdown"
                | "mdown"
                | "mkd"
                | "mdx"
                | "txt"
                | "text"
                | "rst"
                | "org"
                | "tex"
                | "html"
                | "htm"
                | "css"
                | "scss"
                | "less"
                | "json"
                | "jsonc"
                | "yaml"
                | "yml"
                | "toml"
                | "xml"
                | "csv"
                | "js"
                | "jsx"
                | "ts"
                | "tsx"
                | "vue"
                | "svelte"
                | "rs"
                | "py"
                | "go"
                | "java"
                | "kt"
                | "c"
                | "cpp"
                | "h"
                | "hpp"
                | "cs"
                | "sh"
                | "ps1"
                | "bat"
                | "cmd"
                | "sql"
        )
    )
}

fn search_preview(line: &str) -> String {
    let trimmed = line.trim();
    let mut preview = trimmed.chars().take(240).collect::<String>();
    if trimmed.chars().count() > 240 {
        preview.push('…');
    }
    preview
}

fn normalized_relative(path: &Path) -> String {
    path.components()
        .map(|component| component.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

fn default_max_results() -> usize {
    500
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn request(root: &Path, query: &str) -> WorkspaceSearchRequest {
        WorkspaceSearchRequest {
            root: path_string(root),
            query: query.to_string(),
            case_sensitive: false,
            whole_word: false,
            regex: false,
            max_results: 100,
        }
    }

    #[test]
    fn searches_literal_text_in_markdown_files() {
        let directory = tempdir().unwrap();
        fs::write(directory.path().join("one.md"), "Alpha\nquiet words\n").unwrap();
        fs::write(directory.path().join("two.md"), "QUIET again\n").unwrap();
        let matcher = Matcher::build(&request(directory.path(), "quiet")).unwrap();
        let results = search_file(
            directory.path(),
            &directory.path().join("one.md"),
            &matcher,
            10,
        )
        .unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].line_number, 2);
    }

    #[test]
    fn supports_regex_and_whole_word() {
        let directory = tempdir().unwrap();
        fs::write(directory.path().join("one.md"), "cat concatenate cat\n").unwrap();
        let mut options = request(directory.path(), "cat");
        options.whole_word = true;
        let matcher = Matcher::build(&options).unwrap();
        let line = "cat concatenate cat";
        let (start, end) = matcher.find(line).unwrap();
        assert_eq!(&line[start..end], "cat");
    }
    #[test]
    fn first_result_in_ten_thousand_files() {
        let directory = tempdir().unwrap();
        for index in 0..10_000 {
            let content = if index == 0 {
                "needle at the end\n"
            } else {
                "ordinary markdown text\n"
            };
            fs::write(
                directory.path().join(format!("document-{index:05}.md")),
                content,
            )
            .unwrap();
        }
        let matcher = Matcher::build(&request(directory.path(), "needle")).unwrap();
        let started = std::time::Instant::now();
        let first = WalkDir::new(directory.path())
            .follow_links(false)
            .into_iter()
            .filter_map(Result::ok)
            .filter(|entry| entry.file_type().is_file())
            .find_map(|entry| {
                search_file(directory.path(), entry.path(), &matcher, 1)
                    .ok()
                    .and_then(|mut results| results.pop())
            });
        let elapsed = started.elapsed();
        assert!(first.is_some());
        assert!(
            elapsed.as_millis() < 300,
            "first search result took {elapsed:?}"
        );
    }

    #[test]
    fn rejects_invalid_regex() {
        let directory = tempdir().unwrap();
        let mut options = request(directory.path(), "[");
        options.regex = true;
        assert_eq!(Matcher::build(&options).unwrap_err().code, "invalid_regex");
    }
}
