#[cfg(windows)]
mod platform {
    use tauri::{Manager, WebviewWindow, Window, WindowEvent};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        ICoreWebView2_19,
    };
    use windows::core::Interface;

    fn apply_level(window: &WebviewWindow, low: bool) {
        let result = window.with_webview(move |platform| {
            let controller = platform.controller();
            let core = match unsafe { controller.CoreWebView2() } {
                Ok(core) => core,
                Err(error) => {
                    eprintln!("webview memory level: controller unavailable: {error}");
                    return;
                }
            };
            let core = match core.cast::<ICoreWebView2_19>() {
                Ok(core) => core,
                Err(error) => {
                    eprintln!("webview memory level: runtime unavailable: {error}");
                    return;
                }
            };
            let level = if low {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            if let Err(error) = unsafe { core.SetMemoryUsageTargetLevel(level) } {
                eprintln!("webview memory level: apply failed: {error}");
            }
        });
        if let Err(error) = result {
            eprintln!("webview memory level: dispatch failed: {error}");
        }
    }

    pub fn handle_window_event(window: &Window, event: &WindowEvent) {
        let target = match event {
            WindowEvent::Focused(focused) => Some(!*focused),
            WindowEvent::Resized(_) if window.is_minimized().unwrap_or(false) => Some(true),
            _ => None,
        };
        let Some(low) = target else {
            return;
        };
        let Some(webview) = window.app_handle().get_webview_window(window.label()) else {
            return;
        };
        apply_level(&webview, low);
    }
}

#[cfg(windows)]
pub use platform::handle_window_event;

#[cfg(not(windows))]
pub fn handle_window_event(_window: &tauri::Window, _event: &tauri::WindowEvent) {}
