use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpellDictionaryInfo {
    pub id: String,
    pub name: String,
    pub aff_path: String,
    pub dic_path: String,
    pub personal: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpellDictionaryContent {
    pub aff: String,
    pub dic: String,
}

fn safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|character| character.is_alphanumeric() || matches!(character, '-' | '_' | '.'))
        && !id.contains("..")
}

fn dictionary_files(root: &Path, id: &str) -> AppResult<(PathBuf, PathBuf)> {
    if !safe_id(id) {
        return Err(AppError::invalid_path("Invalid dictionary identifier."));
    }
    let aff = root.join(format!("{id}.aff"));
    let dic = root.join(format!("{id}.dic"));
    if !aff.is_file() || !dic.is_file() {
        return Err(AppError::new(
            "dictionary_not_found",
            "Spell dictionary was not found.",
        ));
    }
    Ok((aff, dic))
}

#[tauri::command]
pub fn list_spell_dictionaries(state: State<'_, AppState>) -> AppResult<Vec<SpellDictionaryInfo>> {
    let root = Path::new(&state.paths.dictionaries_dir);
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut dictionaries = Vec::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("aff") {
            continue;
        }
        let Some(id) = path.file_stem().and_then(|value| value.to_str()) else {
            continue;
        };
        let dic = path.with_extension("dic");
        if !dic.is_file() || !safe_id(id) {
            continue;
        }
        let personal = id.starts_with("personal-");
        dictionaries.push(SpellDictionaryInfo {
            id: id.to_string(),
            name: id.replace(['-', '_'], " "),
            aff_path: path.to_string_lossy().to_string(),
            dic_path: dic.to_string_lossy().to_string(),
            personal,
        });
    }
    dictionaries.sort_by_key(|left| left.name.to_lowercase());
    Ok(dictionaries)
}

#[tauri::command]
pub fn read_spell_dictionary(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<SpellDictionaryContent> {
    let (aff, dic) = dictionary_files(Path::new(&state.paths.dictionaries_dir), &id)?;
    Ok(SpellDictionaryContent {
        aff: fs::read_to_string(aff)?,
        dic: fs::read_to_string(dic)?,
    })
}

#[tauri::command]
pub fn add_spell_word(state: State<'_, AppState>, language: String, word: String) -> AppResult<()> {
    let normalized = word.trim();
    if normalized.is_empty() || normalized.len() > 128 || normalized.contains(['\r', '\n']) {
        return Err(AppError::new(
            "invalid_spell_word",
            "Spell word is invalid.",
        ));
    }
    let language = if language.is_empty() {
        "en".to_string()
    } else {
        language
            .chars()
            .filter(|character| character.is_ascii_alphanumeric() || *character == '-')
            .collect()
    };
    let root = Path::new(&state.paths.dictionaries_dir);
    let id = format!("personal-{language}");
    let aff = root.join(format!("{id}.aff"));
    let dic = root.join(format!("{id}.dic"));
    if !aff.exists() {
        fs::write(&aff, "SET UTF-8\n")?;
    }
    let mut words: Vec<String> = if dic.exists() {
        fs::read_to_string(&dic)?
            .lines()
            .skip(1)
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .map(ToOwned::to_owned)
            .collect()
    } else {
        Vec::new()
    };
    if !words
        .iter()
        .any(|existing| existing.eq_ignore_ascii_case(normalized))
    {
        words.push(normalized.to_string());
    }
    words.sort_by_key(|value| value.to_lowercase());
    let mut content = format!("{}\n", words.len());
    content.push_str(&words.join("\n"));
    content.push('\n');
    fs::write(dic, content)?;
    Ok(())
}

#[tauri::command]
pub fn open_dictionaries_folder(state: State<'_, AppState>) -> AppResult<()> {
    let path = PathBuf::from(&state.paths.dictionaries_dir);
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
    fn rejects_unsafe_dictionary_ids() {
        assert!(safe_id("en-US"));
        assert!(!safe_id("../en"));
        assert!(!safe_id("a/b"));
    }

    #[test]
    fn dictionary_pair_requires_both_files() {
        let root = tempdir().unwrap();
        fs::write(root.path().join("en.aff"), "SET UTF-8").unwrap();
        assert!(dictionary_files(root.path(), "en").is_err());
    }
}
