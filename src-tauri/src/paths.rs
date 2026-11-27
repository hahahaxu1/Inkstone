use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPaths {
    pub config_dir: String,
    pub data_dir: String,
    pub recovery_dir: String,
    pub themes_dir: String,
    pub dictionaries_dir: String,
}

impl AppPaths {
    pub fn from_app(app: &AppHandle) -> AppResult<Self> {
        let paths = app.path();
        let (config_dir, data_dir) = if let Some(root) = std::env::var_os("INKSTONE_DATA_ROOT") {
            let root = PathBuf::from(root);
            (root.join("config"), root.join("data"))
        } else {
            let config_dir = paths
                .app_config_dir()
                .map_err(|error| AppError::new("path_unavailable", error.to_string()))?;
            let data_dir = paths
                .app_local_data_dir()
                .map_err(|error| AppError::new("path_unavailable", error.to_string()))?;
            (config_dir, data_dir)
        };
        let recovery_dir = data_dir.join("recovery");
        let themes_dir = config_dir.join("themes");
        let dictionaries_dir = config_dir.join("dictionaries");

        for directory in [
            &config_dir,
            &data_dir,
            &recovery_dir,
            &themes_dir,
            &dictionaries_dir,
        ] {
            fs::create_dir_all(directory)?;
        }

        Ok(Self {
            config_dir: path_string(&config_dir),
            data_dir: path_string(&data_dir),
            recovery_dir: path_string(&recovery_dir),
            themes_dir: path_string(&themes_dir),
            dictionaries_dir: path_string(&dictionaries_dir),
        })
    }

    pub fn config_path(&self) -> PathBuf {
        PathBuf::from(&self.config_dir).join("settings.json")
    }

    pub fn session_path(&self) -> PathBuf {
        PathBuf::from(&self.config_dir).join("session.json")
    }

    pub fn recovery_path(&self) -> PathBuf {
        PathBuf::from(&self.recovery_dir)
    }
}

pub fn path_string(path: &std::path::Path) -> String {
    let raw = path.to_string_lossy();
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.into_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn strips_windows_verbatim_prefix() {
        assert_eq!(
            path_string(Path::new(r"\\?\D:\Writing\note.md")),
            r"D:\Writing\note.md"
        );
    }

    #[test]
    fn normalizes_verbatim_unc_paths() {
        assert_eq!(
            path_string(Path::new(r"\\?\UNC\server\share\note.md")),
            r"\\server\share\note.md"
        );
    }
}
