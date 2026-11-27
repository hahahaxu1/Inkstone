use crate::commands::AppState;
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;
use winreg::RegKey;
use winreg::enums::{HKEY_CURRENT_USER, KEY_ALL_ACCESS};

const PROG_ID: &str = "Inkstone.Markdown";
const MARKDOWN_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellIntegrationStatus {
    pub file_association: bool,
    pub explorer_new: bool,
    pub shell_command: bool,
    pub executable: String,
    pub command_directory: String,
}

fn hkcu() -> RegKey {
    RegKey::predef(HKEY_CURRENT_USER)
}

fn current_executable() -> AppResult<PathBuf> {
    std::env::current_exe()
        .map_err(|error| AppError::new("executable_path_failed", error.to_string()))
}

fn command_directory(state: &AppState) -> PathBuf {
    PathBuf::from(&state.paths.data_dir).join("bin")
}

fn shell_command_path(state: &AppState) -> PathBuf {
    command_directory(state).join("inkstone.cmd")
}

fn open_command(executable: &Path) -> String {
    format!("\"{}\" \"%1\"", executable.display())
}

fn remove_registry_tree(root: &RegKey, path: &str) {
    if let Ok(key) = root.open_subkey_with_flags(path, KEY_ALL_ACCESS) {
        let children: Vec<String> = key.enum_keys().filter_map(Result::ok).collect();
        drop(key);
        for child in children {
            remove_registry_tree(root, &format!("{path}\\{child}"));
        }
        let _ = root.delete_subkey(path);
    }
}

fn path_contains(path_value: &str, target: &Path) -> bool {
    path_value
        .split(';')
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .any(|entry| {
            Path::new(entry)
                .to_string_lossy()
                .eq_ignore_ascii_case(&target.to_string_lossy())
        })
}

fn update_user_path(state: &AppState, add: bool) -> AppResult<()> {
    let environment = hkcu()
        .open_subkey_with_flags("Environment", KEY_ALL_ACCESS)
        .or_else(|_| hkcu().create_subkey("Environment").map(|(key, _)| key))?;
    let current: String = environment.get_value("Path").unwrap_or_default();
    let directory = command_directory(state);
    let mut entries: Vec<String> = current
        .split(';')
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .map(ToOwned::to_owned)
        .collect();
    if add {
        if !path_contains(&current, &directory) {
            entries.push(directory.to_string_lossy().to_string());
        }
    } else {
        entries.retain(|entry| {
            !Path::new(entry)
                .to_string_lossy()
                .eq_ignore_ascii_case(&directory.to_string_lossy())
        });
    }
    environment.set_value("Path", &entries.join(";"))?;
    Ok(())
}

#[tauri::command]
pub fn get_shell_integration_status(
    state: State<'_, AppState>,
) -> AppResult<ShellIntegrationStatus> {
    let root = hkcu();
    let executable = current_executable()?;
    let association = root
        .open_subkey("Software\\Classes\\.md")
        .and_then(|key| key.get_value::<String, _>(""))
        .map(|value| value == PROG_ID)
        .unwrap_or(false);
    let explorer_new = root
        .open_subkey("Software\\Classes\\.md\\ShellNew")
        .and_then(|key| key.get_value::<String, _>("NullFile"))
        .is_ok();
    let command_directory = command_directory(&state);
    let shell_command = root
        .open_subkey("Environment")
        .and_then(|key| key.get_value::<String, _>("Path"))
        .map(|value| path_contains(&value, &command_directory))
        .unwrap_or(false);
    Ok(ShellIntegrationStatus {
        file_association: association,
        explorer_new,
        shell_command,
        executable: executable.to_string_lossy().to_string(),
        command_directory: command_directory.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn install_shell_integration(state: State<'_, AppState>) -> AppResult<ShellIntegrationStatus> {
    let executable = current_executable()?;
    let root = hkcu();
    let (prog_id, _) = root.create_subkey(format!("Software\\Classes\\{PROG_ID}"))?;
    prog_id.set_value("", &"Inkstone Markdown Document")?;
    let (icon, _) = root.create_subkey(format!("Software\\Classes\\{PROG_ID}\\DefaultIcon"))?;
    icon.set_value("", &format!("\"{}\",0", executable.display()))?;
    let (command, _) = root.create_subkey(format!(
        "Software\\Classes\\{PROG_ID}\\shell\\open\\command"
    ))?;
    command.set_value("", &open_command(&executable))?;

    for extension in MARKDOWN_EXTENSIONS {
        let extension_path = format!("Software\\Classes\\.{extension}");
        let (extension_key, _) = root.create_subkey(&extension_path)?;
        extension_key.set_value("", &PROG_ID)?;
        let (open_with, _) = root.create_subkey(format!("{extension_path}\\OpenWithProgids"))?;
        open_with.set_value(PROG_ID, &"")?;
        let (shell_new, _) = root.create_subkey(format!("{extension_path}\\ShellNew"))?;
        shell_new.set_value("NullFile", &"")?;
    }

    let application_path = "Software\\Classes\\Applications\\inkstone.exe";
    let (application, _) = root.create_subkey(application_path)?;
    application.set_value("FriendlyAppName", &"Inkstone")?;
    let (application_command, _) =
        root.create_subkey(format!("{application_path}\\shell\\open\\command"))?;
    application_command.set_value("", &open_command(&executable))?;
    let (supported, _) = root.create_subkey(format!("{application_path}\\SupportedTypes"))?;
    supported.set_value(".md", &"")?;

    let directory = command_directory(&state);
    fs::create_dir_all(&directory)?;
    let shim = format!("@echo off\r\n\"{}\" %*\r\n", executable.display());
    fs::write(shell_command_path(&state), shim)?;
    update_user_path(&state, true)?;
    get_shell_integration_status(state)
}

#[tauri::command]
pub fn uninstall_shell_integration(
    state: State<'_, AppState>,
) -> AppResult<ShellIntegrationStatus> {
    let root = hkcu();
    remove_registry_tree(&root, &format!("Software\\Classes\\{PROG_ID}"));
    remove_registry_tree(&root, "Software\\Classes\\Applications\\inkstone.exe");
    for extension in MARKDOWN_EXTENSIONS {
        let extension_path = format!("Software\\Classes\\.{extension}");
        remove_registry_tree(&root, &format!("{extension_path}\\OpenWithProgids"));
        remove_registry_tree(&root, &format!("{extension_path}\\ShellNew"));
        if let Ok(extension_key) = root.open_subkey_with_flags(&extension_path, KEY_ALL_ACCESS)
            && extension_key.get_value::<String, _>("").ok().as_deref() == Some(PROG_ID)
        {
            let _ = extension_key.delete_value("");
        }
    }
    update_user_path(&state, false)?;
    let _ = crate::jump_list::clear_history();
    let shim = shell_command_path(&state);
    if shim.is_file() {
        fs::remove_file(shim)?;
    }
    get_shell_integration_status(state)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn command_line_contains_placeholder() {
        let command = open_command(Path::new(r"C:\Apps\Inkstone\inkstone.exe"));
        assert!(command.contains("\"%1\""));
        assert!(command.contains("inkstone.exe"));
    }

    #[test]
    fn detects_path_entries_case_insensitively() {
        let target = Path::new(r"C:\Users\Writer\AppData\Local\Inkstone\bin");
        assert!(path_contains(
            r"C:\Windows;c:\users\writer\appdata\local\inkstone\BIN",
            target
        ));
    }
}
