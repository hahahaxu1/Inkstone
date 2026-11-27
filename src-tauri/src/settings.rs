use crate::atomic_file::write_json_atomic;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub const SETTINGS_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ThemeMode {
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct PdfLayout {
    pub paper_size: String,
    pub page_width_mm: u16,
    pub page_height_mm: u16,
    pub margin_top_mm: u16,
    pub margin_bottom_mm: u16,
    pub margin_left_mm: u16,
    pub margin_right_mm: u16,
    pub print_background: bool,
    pub header_footer: bool,
    pub header_title: String,
    pub footer_text: String,
}

impl Default for PdfLayout {
    fn default() -> Self {
        Self {
            paper_size: "a4".to_string(),
            page_width_mm: 210,
            page_height_mm: 297,
            margin_top_mm: 20,
            margin_bottom_mm: 20,
            margin_left_mm: 18,
            margin_right_mm: 18,
            print_background: true,
            header_footer: false,
            header_title: String::new(),
            footer_text: String::new(),
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct ExportPreset {
    pub id: String,
    pub name: String,
    pub format: String,
    pub raw_target: Option<String>,
    pub extra_args: Vec<String>,
    pub reference_doc: Option<String>,
    pub pdf_engine: Option<String>,
    pub output_path: Option<String>,
    pub include_styles: bool,
    #[serde(default)]
    pub custom_program: Option<String>,
    #[serde(default)]
    pub custom_args: Vec<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub schema_version: u32,
    pub theme: ThemeMode,
    pub custom_theme_id: Option<String>,
    pub language: String,
    pub auto_save: bool,
    pub auto_save_interval_secs: u64,
    pub copy_mode: String,
    pub recovery_interval_secs: u64,
    pub restore_last_session: bool,
    pub default_extension: String,
    pub font_size: u16,
    pub editor_width: u16,
    pub show_sidebar: bool,
    pub confirm_external_changes: bool,
    pub ensure_final_newline: bool,
    pub auto_pair_brackets: bool,
    pub smart_punctuation: bool,
    pub latex_math_delimiters: bool,
    pub tab_size: u8,
    pub show_character_count: bool,
    pub show_word_count: bool,
    pub show_reading_time: bool,
    pub spell_check: bool,
    pub spell_language: String,
    pub spell_user_dictionaries: Vec<String>,
    pub image_uploader: String,
    pub picgo_path: Option<String>,
    pub piclist_path: Option<String>,
    pub custom_upload_command: Option<String>,
    pub image_storage: String,
    pub image_custom_folder: Option<String>,
    pub remember_recent_files: bool,
    pub recent_files: Vec<String>,
    pub recent_folders: Vec<String>,
    pub pinned_folders: Vec<String>,
    pub last_workspace: Option<String>,
    pub pandoc_path: Option<String>,
    pub default_export_folder: Option<String>,
    pub image_export_width: u32,
    pub image_export_quality: f32,
    pub export_presets: Vec<ExportPreset>,
    pub pdf_layout: PdfLayout,
    pub custom_shortcuts: std::collections::BTreeMap<String, String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            schema_version: SETTINGS_SCHEMA_VERSION,
            theme: ThemeMode::System,
            custom_theme_id: None,
            language: "zh-CN".to_string(),
            auto_save: false,
            auto_save_interval_secs: 300,
            copy_mode: "rich".to_string(),
            recovery_interval_secs: 5,
            restore_last_session: true,
            default_extension: "md".to_string(),
            font_size: 17,
            editor_width: 760,
            show_sidebar: true,
            confirm_external_changes: true,
            ensure_final_newline: false,
            auto_pair_brackets: true,
            smart_punctuation: true,
            latex_math_delimiters: true,
            tab_size: 2,
            show_character_count: true,
            show_word_count: true,
            show_reading_time: true,
            spell_check: true,
            spell_language: "en".to_string(),
            spell_user_dictionaries: Vec::new(),
            image_uploader: "none".to_string(),
            picgo_path: None,
            piclist_path: None,
            custom_upload_command: None,
            image_storage: "assets".to_string(),
            image_custom_folder: None,
            remember_recent_files: true,
            recent_files: Vec::new(),
            recent_folders: Vec::new(),
            pinned_folders: Vec::new(),
            last_workspace: None,
            pandoc_path: None,
            default_export_folder: None,
            image_export_width: 900,
            image_export_quality: 0.94,
            export_presets: Vec::new(),
            pdf_layout: PdfLayout::default(),
            custom_shortcuts: std::collections::BTreeMap::new(),
        }
    }
}

pub fn load_settings(path: &Path) -> AppResult<AppSettings> {
    if !path.exists() {
        return Ok(AppSettings::default());
    }

    let bytes = fs::read(path)?;
    match serde_json::from_slice::<AppSettings>(&bytes) {
        Ok(settings) => Ok(settings),
        Err(error) => {
            let timestamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            let backup = path.with_file_name(format!("settings.corrupt-{timestamp}.json"));
            fs::rename(path, &backup)?;
            Err(AppError::new(
                "settings_corrupt",
                format!(
                    "Settings were invalid and moved to {}: {error}",
                    backup.display()
                ),
            ))
        }
    }
}

pub fn save_settings(path: &Path, settings: &AppSettings) -> AppResult<()> {
    if settings.schema_version > SETTINGS_SCHEMA_VERSION {
        return Err(AppError::new(
            "settings_version_unsupported",
            format!(
                "Settings schema {} is newer than this app.",
                settings.schema_version
            ),
        ));
    }
    write_json_atomic(path, settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn defaults_round_trip() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("settings.json");
        let settings = AppSettings::default();
        save_settings(&path, &settings).unwrap();
        let loaded = load_settings(&path).unwrap();
        assert_eq!(loaded, settings);
    }

    #[test]
    fn older_settings_fill_new_defaults() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("settings.json");
        fs::write(&path, br#"{"schemaVersion":1}"#).unwrap();
        let loaded = load_settings(&path).unwrap();
        assert!(loaded.auto_pair_brackets);
        assert!(loaded.smart_punctuation);
        assert!(loaded.latex_math_delimiters);
        assert_eq!(loaded.tab_size, 2);
        assert!(!loaded.ensure_final_newline);
    }

    #[test]
    fn corrupt_settings_are_backed_up() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("settings.json");
        fs::write(&path, b"not json").unwrap();
        let error = load_settings(&path).unwrap_err();
        assert_eq!(error.code, "settings_corrupt");
        assert!(!path.exists());
        assert!(fs::read_dir(directory.path()).unwrap().any(|entry| {
            entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("settings.corrupt-")
        }));
    }
}
