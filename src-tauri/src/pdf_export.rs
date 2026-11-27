#[cfg(windows)]
mod platform {
    use crate::error::{AppError, AppResult};
    use crate::export::ExportResult;
    use serde::Deserialize;
    use std::io::Write;
    use std::sync::mpsc;
    use std::time::Duration;
    use tauri::webview::PageLoadEvent;
    use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::PrintToPdfCompletedHandler;
    use windows::core::{HSTRING, Interface};

    #[derive(Debug, Deserialize)]
    #[serde(rename_all = "camelCase")]
    pub struct PdfExportRequest {
        pub title: String,
        pub html: String,
        pub layout: crate::settings::PdfLayout,
        #[serde(default)]
        pub output_path: Option<String>,
    }

    fn start_print(
        core: ICoreWebView2_16,
        layout: crate::settings::PdfLayout,
        output: std::path::PathBuf,
        sender: mpsc::Sender<AppResult<()>>,
    ) -> webview2_com::Result<()> {
        let environment = unsafe { core.cast::<ICoreWebView2_2>()?.Environment()? };
        let print_settings = unsafe {
            environment
                .cast::<ICoreWebView2Environment6>()?
                .CreatePrintSettings()?
        };
        unsafe {
            print_settings.SetPageWidth(layout.page_width_mm as f64 / 25.4)?;
            print_settings.SetPageHeight(layout.page_height_mm as f64 / 25.4)?;
            print_settings.SetMarginTop(layout.margin_top_mm as f64 / 25.4)?;
            print_settings.SetMarginBottom(layout.margin_bottom_mm as f64 / 25.4)?;
            print_settings.SetMarginLeft(layout.margin_left_mm as f64 / 25.4)?;
            print_settings.SetMarginRight(layout.margin_right_mm as f64 / 25.4)?;
            print_settings.SetShouldPrintBackgrounds(layout.print_background)?;
            print_settings.SetShouldPrintHeaderAndFooter(layout.header_footer)?;
            if !layout.header_title.is_empty() {
                print_settings.SetHeaderTitle(&HSTRING::from(layout.header_title.as_str()))?;
            }
            if !layout.footer_text.is_empty() {
                print_settings.SetFooterUri(&HSTRING::from(layout.footer_text.as_str()))?;
            }
        }

        let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, success| {
            let outcome = match result {
                Ok(()) if success => Ok(()),
                Ok(()) => Err(AppError::new(
                    "pdf_print_failed",
                    "WebView2 did not complete PDF printing.",
                )),
                Err(error) => Err(AppError::new("pdf_print_failed", error.to_string())),
            };
            let _ = sender.send(outcome);
            Ok(())
        }));
        unsafe {
            core.PrintToPdf(
                &HSTRING::from(output.as_os_str()),
                Some(&print_settings),
                &handler,
            )
        }
        .map_err(webview2_com::Error::WindowsError)
    }

    fn add_pdf_title_bookmark(path: &std::path::Path, title: &str) -> AppResult<()> {
        use lopdf::{Document, Object, dictionary};
        if title.trim().is_empty() {
            return Ok(());
        }
        let mut document = Document::load(path)
            .map_err(|error| AppError::new("pdf_bookmark_failed", error.to_string()))?;
        let page_id = document
            .get_pages()
            .values()
            .next()
            .copied()
            .ok_or_else(|| AppError::new("pdf_bookmark_failed", "PDF has no pages."))?;
        let catalog_id = document
            .trailer
            .get(b"Root")
            .and_then(Object::as_reference)
            .map_err(|error| AppError::new("pdf_bookmark_failed", error.to_string()))?;
        let outlines_id = document.new_object_id();
        let item_id = document.add_object(dictionary! {
            "Title" => Object::string_literal(title),
            "Parent" => Object::Reference(outlines_id),
            "Dest" => vec![Object::Reference(page_id), Object::Name(b"Fit".to_vec())],
        });
        document.objects.insert(
            outlines_id,
            Object::Dictionary(dictionary! {
                "Type" => "Outlines",
                "First" => Object::Reference(item_id),
                "Last" => Object::Reference(item_id),
                "Count" => 1,
            }),
        );
        let catalog_object = document
            .objects
            .get_mut(&catalog_id)
            .ok_or_else(|| AppError::new("pdf_bookmark_failed", "PDF catalog is missing."))?;
        let catalog = catalog_object
            .as_dict_mut()
            .map_err(|error| AppError::new("pdf_bookmark_failed", error.to_string()))?;
        catalog.set("Outlines", Object::Reference(outlines_id));
        catalog.set("PageMode", Object::Name(b"UseOutlines".to_vec()));
        document
            .save(path)
            .map_err(|error| AppError::new("pdf_bookmark_failed", error.to_string()))?;
        Ok(())
    }

    pub async fn export_pdf_impl(
        app: AppHandle,
        request: PdfExportRequest,
    ) -> AppResult<ExportResult> {
        let PdfExportRequest {
            title,
            html,
            layout,
            output_path,
        } = request;
        let bookmark_title = title.clone();
        let output = tauri::async_runtime::spawn_blocking(move || {
            if let Some(path) = output_path {
                let path = std::path::PathBuf::from(path);
                if let Some(parent) = path.parent()
                    && !parent.as_os_str().is_empty()
                {
                    std::fs::create_dir_all(parent)?;
                }
                return Ok(path);
            }
            rfd::FileDialog::new()
                .set_title("Export PDF")
                .set_file_name(format!(
                    "{}.pdf",
                    title.replace(['\\', '/', ':', '*', '?', '"', '<', '>', '|'], "-")
                ))
                .add_filter("PDF", &["pdf"])
                .save_file()
                .ok_or_else(|| AppError::new("export_cancelled", "Export was cancelled."))
        })
        .await
        .map_err(|error| AppError::new("task_failed", error.to_string()))??;

        let mut file = tempfile::Builder::new()
            .prefix("inkstone-pdf-")
            .suffix(".html")
            .tempfile()
            .map_err(|error| AppError::new("temporary_file_failed", error.to_string()))?;
        file.write_all(html.as_bytes())?;
        let temp_path = file.into_temp_path();
        let url = tauri::Url::from_file_path(&temp_path)
            .map_err(|_| AppError::new("invalid_path", "Unable to create the PDF document URL."))?;
        let (tx, rx) = mpsc::channel::<AppResult<()>>();
        let output_for_window = output.clone();
        let label = format!("pdf-export-{}", std::process::id());
        let window_label = label.clone();
        let sender_for_build = tx.clone();
        let builder_app = app.clone();
        app.clone()
            .run_on_main_thread(move || {
                let temp_path = temp_path;
                let sender_for_load = sender_for_build.clone();
                let output = output_for_window;
                let layout = layout.clone();
                let build =
                    WebviewWindowBuilder::new(&builder_app, label, WebviewUrl::External(url))
                        .title("Inkstone PDF Export")
                        .visible(false)
                        .inner_size(1024.0, 1400.0)
                        .on_page_load(move |window, payload| {
                            if !matches!(payload.event(), PageLoadEvent::Finished) {
                                return;
                            }
                            let _keep_temp = &temp_path;
                            let webview_sender = sender_for_load.clone();
                            let output = output.clone();
                            let layout = layout.clone();
                            if let Err(error) = window.with_webview(move |platform| {
                                let result = (|| -> AppResult<()> {
                                    let controller = platform.controller();
                                    let core =
                                        unsafe { controller.CoreWebView2() }.map_err(|error| {
                                            AppError::new("webview2_failed", error.to_string())
                                        })?;
                                    let printable =
                                        core.cast::<ICoreWebView2_16>().map_err(|error| {
                                            AppError::new(
                                                "webview2_version_unsupported",
                                                error.to_string(),
                                            )
                                        })?;
                                    start_print(printable, layout, output, webview_sender.clone())
                                        .map_err(|error| {
                                            AppError::new("pdf_print_failed", error.to_string())
                                        })
                                })();
                                if let Err(error) = result {
                                    let _ = webview_sender.send(Err(error));
                                }
                            }) {
                                let _ = sender_for_load
                                    .send(Err(AppError::new("webview2_failed", error.to_string())));
                            }
                        })
                        .build();
                if let Err(error) = build {
                    let _ = sender_for_build.send(Err(AppError::new(
                        "window_create_failed",
                        error.to_string(),
                    )));
                }
            })
            .map_err(|error| AppError::new("main_thread_failed", error.to_string()))?;

        let print_result = tauri::async_runtime::spawn_blocking(move || {
            rx.recv_timeout(Duration::from_secs(90))
                .map_err(|_| AppError::new("pdf_timeout", "PDF export timed out."))?
        })
        .await
        .map_err(|error| AppError::new("task_failed", error.to_string()))?;

        if let Some(window) = app.get_webview_window(&window_label) {
            let _ = window.destroy();
        }
        print_result?;

        if !output.is_file() {
            return Err(AppError::new(
                "pdf_missing_output",
                "PDF export finished without creating an output file.",
            ));
        }

        add_pdf_title_bookmark(&output, &bookmark_title)?;
        Ok(ExportResult {
            path: output.to_string_lossy().to_string(),
            format: "pdf".to_string(),
        })
    }
}

#[cfg(windows)]
pub use platform::PdfExportRequest;

#[cfg(windows)]
#[tauri::command]
pub async fn export_pdf(
    app: tauri::AppHandle,
    request: PdfExportRequest,
) -> crate::error::AppResult<crate::export::ExportResult> {
    platform::export_pdf_impl(app, request).await
}
