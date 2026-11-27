use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ThemeManifest {
    pub id: String,
    pub name: String,
    pub author: String,
    pub version: String,
    pub dark: bool,
    pub description: String,
    pub css: String,
}

impl Default for ThemeManifest {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            author: String::new(),
            version: "1.0.0".to_string(),
            dark: false,
            description: String::new(),
            css: "theme.css".to_string(),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomTheme {
    pub manifest: ThemeManifest,
    pub directory: String,
}

fn safe_theme_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|character| character.is_alphanumeric() || matches!(character, '-' | '_' | '.'))
        && !id.contains("..")
}

pub fn list_themes(root: &Path) -> AppResult<Vec<CustomTheme>> {
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut themes = Vec::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        if !entry.file_type()?.is_dir() {
            continue;
        }
        let directory = entry.path();
        let manifest_path = directory.join("theme.json");
        if !manifest_path.is_file() {
            continue;
        }
        let bytes = fs::read(&manifest_path)?;
        let mut manifest: ThemeManifest = serde_json::from_slice(&bytes).unwrap_or_default();
        if manifest.id.is_empty() {
            manifest.id = entry.file_name().to_string_lossy().to_string();
        }
        if !safe_theme_id(&manifest.id) {
            continue;
        }
        if manifest.name.is_empty() {
            manifest.name = manifest.id.clone();
        }
        if manifest.css.is_empty() {
            manifest.css = "theme.css".to_string();
        }
        themes.push(CustomTheme {
            manifest,
            directory: directory.to_string_lossy().to_string(),
        });
    }
    themes.sort_by(|left, right| {
        left.manifest
            .name
            .to_lowercase()
            .cmp(&right.manifest.name.to_lowercase())
    });
    Ok(themes)
}

pub fn theme_directory(root: &Path, id: &str) -> AppResult<PathBuf> {
    if !safe_theme_id(id) {
        return Err(AppError::invalid_path("Invalid theme identifier."));
    }
    let manifest_path = root.join(id).join("theme.json");
    if manifest_path.is_file() {
        return Ok(root.join(id));
    }
    for theme in list_themes(root)? {
        if theme.manifest.id == id {
            return Ok(PathBuf::from(theme.directory));
        }
    }
    Err(AppError::new(
        "theme_not_found",
        "Custom theme was not found.",
    ))
}

#[tauri::command]
pub fn list_custom_themes(
    state: State<'_, crate::commands::AppState>,
) -> AppResult<Vec<CustomTheme>> {
    list_themes(Path::new(&state.paths.themes_dir))
}

#[tauri::command]
pub fn get_theme_css(state: State<'_, crate::commands::AppState>, id: String) -> AppResult<String> {
    let directory = theme_directory(Path::new(&state.paths.themes_dir), &id)?;
    let manifest_bytes = fs::read(directory.join("theme.json"))?;
    let manifest: ThemeManifest = serde_json::from_slice(&manifest_bytes).unwrap_or_default();
    let css_name = if manifest.css.is_empty() {
        "theme.css".to_string()
    } else {
        manifest.css
    };
    if css_name.contains("..") || Path::new(&css_name).is_absolute() {
        return Err(AppError::invalid_path("Invalid theme CSS path."));
    }
    let css_path = directory.join(css_name);
    if !css_path.is_file() {
        return Err(AppError::new(
            "theme_css_missing",
            "Theme CSS file was not found.",
        ));
    }
    let mut css = fs::read_to_string(css_path)?;
    let mut overrides = fs::read_dir(&directory)?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .and_then(|value| value.to_str())
                .is_some_and(|value| value.eq_ignore_ascii_case("css"))
                && path
                    .file_name()
                    .and_then(|value| value.to_str())
                    .is_some_and(|value| value.ends_with(".user.css"))
        })
        .collect::<Vec<_>>();
    overrides.sort();
    for override_path in overrides {
        css.push('\n');
        css.push_str(&fs::read_to_string(override_path)?);
    }
    Ok(css)
}

#[tauri::command]
pub fn open_themes_folder(state: State<'_, crate::commands::AppState>) -> AppResult<()> {
    let path = PathBuf::from(&state.paths.themes_dir);
    fs::create_dir_all(&path)?;
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|error| AppError::new("open_folder_failed", error.to_string()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn lists_and_reads_custom_theme() {
        let root = tempdir().unwrap();
        let theme = root.path().join("folio-dark");
        fs::create_dir(&theme).unwrap();
        fs::write(
            theme.join("theme.json"),
            r#"{"id":"folio-dark","name":"Folio Dark","css":"theme.css"}"#,
        )
        .unwrap();
        fs::write(theme.join("theme.css"), ":root{--accent:#9db8a9;}").unwrap();
        let themes = list_themes(root.path()).unwrap();
        assert_eq!(themes.len(), 1);
        assert_eq!(themes[0].manifest.name, "Folio Dark");
        assert!(safe_theme_id("folio-dark"));
        assert!(!safe_theme_id("../escape"));
    }
}
