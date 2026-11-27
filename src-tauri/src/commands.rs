use crate::document::{
    DocumentSnapshot, DocumentStatus, SaveDocumentRequest, SaveDocumentResult, document_status,
    read_document, suggested_file_name, write_document,
};
use crate::error::{AppError, AppResult};
use crate::paths::AppPaths;
use crate::recovery::{
    CreateRecoveryDraft, RecoveryDraft, RecoveryDraftSummary, discard_recovery_draft,
    list_recovery_drafts, read_recovery_draft, save_recovery_draft,
};
use crate::search::{WorkspaceSearchRequest, start_workspace_search as spawn_workspace_search};
use crate::session::{SessionSnapshot, load_session, save_session};
use crate::settings::{AppSettings, save_settings};
use crate::watcher::create_workspace_watcher;
use crate::workspace::{
    WorkspaceSnapshot, create_workspace_entry as create_workspace_entry_impl,
    delete_workspace_entry as delete_workspace_entry_impl,
    duplicate_workspace_entry as duplicate_workspace_entry_impl, open_workspace_folder,
    rename_workspace_entry as rename_workspace_entry_impl, scan_workspace,
};
use rfd::FileDialog;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State};

pub struct AppState {
    pub paths: AppPaths,
    pub settings: Mutex<AppSettings>,
    pub workspace_watcher: Mutex<Option<notify::RecommendedWatcher>>,
    pub initial_path: Mutex<Option<String>>,
}

impl AppState {
    pub fn new(paths: AppPaths, settings: AppSettings, initial_path: Option<String>) -> Self {
        Self {
            paths,
            settings: Mutex::new(settings),
            workspace_watcher: Mutex::new(None),
            initial_path: Mutex::new(initial_path),
        }
    }
}

#[tauri::command]
pub fn get_app_paths(state: State<'_, AppState>) -> AppPaths {
    state.paths.clone()
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    state
        .settings
        .lock()
        .map(|settings| settings.clone())
        .map_err(|_| AppError::new("state_poisoned", "Settings state is unavailable."))
}

#[tauri::command]
pub fn update_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> AppResult<AppSettings> {
    save_settings(&state.paths.config_path(), &settings)?;
    let mut guard = state
        .settings
        .lock()
        .map_err(|_| AppError::new("state_poisoned", "Settings state is unavailable."))?;
    *guard = settings.clone();
    Ok(settings)
}

#[tauri::command]
pub fn reset_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    update_settings(state, AppSettings::default())
}

#[tauri::command]
pub async fn open_document(
    path: Option<String>,
    state: State<'_, AppState>,
) -> AppResult<Option<DocumentSnapshot>> {
    let remember_recent = state
        .settings
        .lock()
        .map_err(|_| AppError::new("state_poisoned", "Settings state is unavailable."))?
        .remember_recent_files;
    tauri::async_runtime::spawn_blocking(move || {
        let selected = match path {
            Some(path) => Some(PathBuf::from(path)),
            None => FileDialog::new()
                .set_title("Open Markdown document")
                .add_filter(
                    "Markdown and text",
                    &["md", "markdown", "mdown", "mkd", "txt", "text"],
                )
                .add_filter("All files", &["*"])
                .pick_file(),
        };
        selected
            .map(|path| {
                let snapshot = read_document(&path)?;
                if remember_recent {
                    crate::jump_list::add_recent(&path);
                }
                Ok(snapshot)
            })
            .transpose()
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn save_document(
    request: SaveDocumentRequest,
    state: State<'_, AppState>,
) -> AppResult<SaveDocumentResult> {
    let default_extension = state
        .settings
        .lock()
        .map_err(|_| AppError::new("state_poisoned", "Settings state is unavailable."))?
        .default_extension
        .clone();

    tauri::async_runtime::spawn_blocking(move || {
        let selected = if request.save_as || request.path.is_none() {
            let suggested = suggested_file_name(&request.title, &default_extension);
            FileDialog::new()
                .set_title("Save Markdown document")
                .set_file_name(&suggested)
                .add_filter("Markdown", &["md", "markdown", "mdown"])
                .add_filter("Plain text", &["txt"])
                .save_file()
        } else {
            request.path.as_ref().map(PathBuf::from)
        };

        let path =
            selected.ok_or_else(|| AppError::new("save_cancelled", "Save was cancelled."))?;
        write_document(&path, &request)
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub fn save_recovery_snapshot(
    state: State<'_, AppState>,
    request: CreateRecoveryDraft,
) -> AppResult<RecoveryDraftSummary> {
    save_recovery_draft(&state.paths.recovery_path(), request)
}

#[tauri::command]
pub fn get_recovery_drafts(state: State<'_, AppState>) -> AppResult<Vec<RecoveryDraftSummary>> {
    list_recovery_drafts(&state.paths.recovery_path())
}

#[tauri::command]
pub fn get_recovery_draft(state: State<'_, AppState>, id: String) -> AppResult<RecoveryDraft> {
    read_recovery_draft(&state.paths.recovery_path(), &id)
}

#[tauri::command]
pub fn discard_recovery(state: State<'_, AppState>, id: String) -> AppResult<()> {
    discard_recovery_draft(&state.paths.recovery_path(), &id)
}

#[tauri::command]
pub async fn open_workspace(path: Option<String>) -> AppResult<Option<WorkspaceSnapshot>> {
    tauri::async_runtime::spawn_blocking(move || {
        let selected = match path {
            Some(path) => Some(PathBuf::from(path)),
            None => FileDialog::new()
                .set_title("Open workspace folder")
                .pick_folder(),
        };
        selected
            .map(|path| open_workspace_folder(&path))
            .transpose()
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn refresh_workspace(root: String) -> AppResult<WorkspaceSnapshot> {
    tauri::async_runtime::spawn_blocking(move || scan_workspace(PathBuf::from(root).as_path()))
        .await
        .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn create_workspace_entry(
    root: String,
    parent_relative: String,
    name: String,
    is_directory: bool,
) -> AppResult<WorkspaceSnapshot> {
    tauri::async_runtime::spawn_blocking(move || {
        create_workspace_entry_impl(
            PathBuf::from(root).as_path(),
            &parent_relative,
            &name,
            is_directory,
        )
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn rename_workspace_entry(
    root: String,
    path: String,
    new_name: String,
) -> AppResult<WorkspaceSnapshot> {
    tauri::async_runtime::spawn_blocking(move || {
        rename_workspace_entry_impl(PathBuf::from(root).as_path(), &path, &new_name)
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn duplicate_workspace_entry(root: String, path: String) -> AppResult<WorkspaceSnapshot> {
    tauri::async_runtime::spawn_blocking(move || {
        duplicate_workspace_entry_impl(PathBuf::from(root).as_path(), &path)
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub async fn delete_workspace_entry(root: String, path: String) -> AppResult<WorkspaceSnapshot> {
    tauri::async_runtime::spawn_blocking(move || {
        delete_workspace_entry_impl(PathBuf::from(root).as_path(), &path)
    })
    .await
    .map_err(|error| AppError::new("task_failed", error.to_string()))?
}

#[tauri::command]
pub fn start_workspace_search(
    app: AppHandle,
    request: WorkspaceSearchRequest,
) -> AppResult<String> {
    spawn_workspace_search(app, request)
}

#[tauri::command]
pub fn get_document_status(path: String) -> AppResult<DocumentStatus> {
    document_status(PathBuf::from(path).as_path())
}

#[tauri::command]
pub fn get_session(state: State<'_, AppState>) -> AppResult<Option<SessionSnapshot>> {
    load_session(&state.paths.session_path())
}

#[tauri::command]
pub fn update_session(state: State<'_, AppState>, session: SessionSnapshot) -> AppResult<()> {
    save_session(&state.paths.session_path(), &session)
}

#[tauri::command]
pub fn watch_workspace(app: AppHandle, state: State<'_, AppState>, root: String) -> AppResult<()> {
    let watcher = create_workspace_watcher(app, root)?;
    let mut guard = state
        .workspace_watcher
        .lock()
        .map_err(|_| AppError::new("state_poisoned", "Workspace watcher state is unavailable."))?;
    *guard = Some(watcher);
    Ok(())
}

#[tauri::command]
pub fn unwatch_workspace(state: State<'_, AppState>) -> AppResult<()> {
    let mut guard = state
        .workspace_watcher
        .lock()
        .map_err(|_| AppError::new("state_poisoned", "Workspace watcher state is unavailable."))?;
    *guard = None;
    Ok(())
}

#[tauri::command]
pub fn take_initial_path(state: State<'_, AppState>) -> AppResult<Option<String>> {
    state
        .initial_path
        .lock()
        .map(|mut path| path.take())
        .map_err(|_| AppError::new("state_poisoned", "Initial path state is unavailable."))
}

#[tauri::command]
pub fn get_path_kind(path: String) -> AppResult<String> {
    let path = PathBuf::from(path);
    if path.is_dir() {
        Ok("directory".to_string())
    } else if path.is_file() {
        Ok("file".to_string())
    } else {
        Err(AppError::invalid_path("Path does not exist."))
    }
}
