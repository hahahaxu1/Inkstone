mod atomic_file;
mod clipboard;
mod commands;
mod document;
mod encoding;
mod error;
mod export;
mod images;
mod jump_list;
mod paths;
mod pdf_export;
mod recovery;
mod search;
mod session;
mod settings;
mod spell;
mod themes;
mod upload;
mod watcher;
mod webview_memory;
mod windowing;
mod windows_integration;
mod workspace;

use commands::{
    AppState, create_workspace_entry, delete_workspace_entry, discard_recovery,
    duplicate_workspace_entry, get_app_paths, get_document_status, get_recovery_draft,
    get_recovery_drafts, get_session, get_settings, open_document, open_workspace,
    refresh_workspace, rename_workspace_entry, reset_settings, save_document,
    save_recovery_snapshot, start_workspace_search, update_session, update_settings,
};
use paths::AppPaths;
use settings::load_settings;
use std::fs;
use std::path::PathBuf;
use tauri::{Emitter, Manager};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(
            |app, arguments, _cwd| {
                if arguments.iter().any(|argument| argument == "--new-window") {
                    let candidate = launch_path(&arguments);
                    if let Err(error) = windowing::create_editor_window(app, candidate.as_deref()) {
                        eprintln!("new window failed: {}: {}", error.code, error.message);
                    }
                    return;
                }
                let _ = app.emit("inkstone://single-instance", arguments);
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            },
        ))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .on_window_event(webview_memory::handle_window_event)
        .register_uri_scheme_protocol("inkstone-asset", |context, request| {
            let token = request.uri().path().trim_start_matches('/');
            let path = context
                .app_handle()
                .try_state::<images::ImageAssetRegistry>()
                .and_then(|registry| registry.resolve(token));
            match path.and_then(|path| fs::read(&path).ok().map(|bytes| (path, bytes))) {
                Some((path, bytes)) => tauri::http::Response::builder()
                    .status(tauri::http::StatusCode::OK)
                    .header(
                        tauri::http::header::CONTENT_TYPE,
                        images::mime_type_for_path(&path),
                    )
                    .header(tauri::http::header::CACHE_CONTROL, "private, max-age=60")
                    .header(tauri::http::header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .body(bytes)
                    .expect("valid image response"),
                None => tauri::http::Response::builder()
                    .status(tauri::http::StatusCode::NOT_FOUND)
                    .header(
                        tauri::http::header::CONTENT_TYPE,
                        "text/plain; charset=utf-8",
                    )
                    .body(b"Image asset not found".to_vec())
                    .expect("valid image error response"),
            }
        })
        .setup(|app| {
            let paths = AppPaths::from_app(app.handle()).map_err(|error| {
                Box::<dyn std::error::Error>::from(format!("{}: {}", error.code, error.message))
            })?;
            let settings = load_settings(&paths.config_path()).unwrap_or_else(|error| {
                eprintln!("settings load failed: {}: {}", error.code, error.message);
                settings::AppSettings::default()
            });
            let initial_path = launch_path(&std::env::args().collect::<Vec<_>>())
                .map(|path| path.to_string_lossy().to_string());
            app.manage(AppState::new(paths, settings, initial_path));
            app.manage(images::ImageAssetRegistry::default());
            if let Ok(executable) = std::env::current_exe()
                && let Err(error) = jump_list::initialize(&executable)
            {
                eprintln!(
                    "jump list initialization failed: {}: {}",
                    error.code, error.message
                );
            }
            if let Some(window) = app.get_webview_window("main") {
                ensure_window_visible(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_paths,
            get_settings,
            update_settings,
            reset_settings,
            open_document,
            save_document,
            save_recovery_snapshot,
            get_recovery_drafts,
            get_recovery_draft,
            discard_recovery,
            open_workspace,
            refresh_workspace,
            create_workspace_entry,
            rename_workspace_entry,
            duplicate_workspace_entry,
            delete_workspace_entry,
            start_workspace_search,
            get_document_status,
            get_session,
            update_session,
            windowing::new_window,
            commands::watch_workspace,
            commands::unwatch_workspace,
            commands::take_initial_path,
            commands::get_path_kind,
            themes::list_custom_themes,
            themes::get_theme_css,
            themes::open_themes_folder,
            spell::list_spell_dictionaries,
            spell::read_spell_dictionary,
            spell::add_spell_word,
            spell::open_dictionaries_folder,
            windows_integration::get_shell_integration_status,
            windows_integration::install_shell_integration,
            windows_integration::uninstall_shell_integration,
            images::resolve_image_asset,
            images::open_image_source,
            images::delete_image_file,
            images::import_image_assets,
            images::import_image_paths,
            images::pick_image_assets,
            export::export_html,
            export::get_pandoc_info,
            export::export_with_pandoc,
            export::run_custom_export,
            export::import_with_pandoc,
            export::export_image_data,
            upload::upload_image,
            upload::test_image_uploader,
            clipboard::copy_image_to_clipboard,
            pdf_export::export_pdf,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Inkstone");
}

fn launch_path(arguments: &[String]) -> Option<PathBuf> {
    arguments
        .iter()
        .filter(|argument| !argument.to_ascii_lowercase().ends_with(".exe"))
        .filter(|argument| !argument.starts_with('-'))
        .map(PathBuf::from)
        .find(|path| path.is_file())
}

fn ensure_window_visible(window: &tauri::WebviewWindow) {
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let Ok(position) = window.outer_position() else {
        return;
    };
    let Ok(size) = window.outer_size() else {
        return;
    };
    let work = monitor.work_area();
    let right = position.x.saturating_add(size.width as i32);
    let bottom = position.y.saturating_add(size.height as i32);
    let work_right = work.position.x.saturating_add(work.size.width as i32);
    let work_bottom = work.position.y.saturating_add(work.size.height as i32);
    let visible_width = right
        .min(work_right)
        .saturating_sub(position.x.max(work.position.x));
    let visible_height = bottom
        .min(work_bottom)
        .saturating_sub(position.y.max(work.position.y));
    if visible_width < 96 || visible_height < 64 {
        let _ = window.center();
    }
    if size.width > work.size.width || size.height > work.size.height {
        let _ = window.set_size(tauri::PhysicalSize::new(
            size.width.min(work.size.width),
            size.height.min(work.size.height),
        ));
    }
}
