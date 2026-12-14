#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{
    atomic::{AtomicBool, AtomicU16, Ordering},
    Mutex, OnceLock,
};
use std::time::Duration;

use tauri::{
    ipc::CapabilityBuilder, window::Color, Manager, Theme, WebviewUrl, WebviewWindowBuilder,
};

mod dashboard_client;
mod dashboard_process;

use dashboard_client::{poll_due_reviews, wait_for_dashboard};
use dashboard_process::{
    available_port, generate_session_token, shutdown_dashboard, start_dashboard,
    stop_dashboard_process,
};

const DASHBOARD_HOST: &str = "127.0.0.1";
static DASHBOARD_PORT: AtomicU16 = AtomicU16::new(0);
static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);
static SESSION_TOKEN: OnceLock<String> = OnceLock::new();
static STARTUP_STATE: Mutex<&str> = Mutex::new("starting");
static STARTUP_ERROR: Mutex<Option<String>> = Mutex::new(None);
static STARTUP_CATEGORY: Mutex<&str> = Mutex::new("startup");

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            startup_status,
            retry_startup,
            restart_fixmind,
            open_logs,
            diagnostics_report,
            updater_log
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            match available_port() {
                Ok(port) => {
                    DASHBOARD_PORT.store(port, Ordering::Release);
                    handle.add_capability(dashboard_capability(port))?;
                    create_main_window(&handle, Some(port))?;
                    log_updater_setup(&handle);
                    start_startup_sequence(handle, port);
                }
                Err(error) => {
                    create_main_window(&handle, None)?;
                    log_updater_setup(&handle);
                    startup_failed(&handle, error);
                }
            }
            let notify_handle = app.handle().clone();
            std::thread::spawn(move || poll_due_reviews(notify_handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building fixmind desktop");
    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::ExitRequested { .. }) {
            shutdown_dashboard(app);
        }
    });
}

fn dashboard_capability(port: u16) -> CapabilityBuilder {
    CapabilityBuilder::new("dashboard")
        .remote(format!("http://{DASHBOARD_HOST}:{port}"))
        .local(false)
        .window("main")
        .permission("core:default")
        .permission("notification:default")
        .permission("updater:default")
}

fn create_main_window(handle: &tauri::AppHandle, dashboard_port: Option<u16>) -> tauri::Result<()> {
    let session_token = SESSION_TOKEN.get_or_init(generate_session_token).clone();
    let initialization_script = dashboard_port.map_or_else(String::new, |port| {
        format!(
            "if (window.location.origin === 'http://{DASHBOARD_HOST}:{port}') {{ Object.defineProperty(window, '__FIXMIND_SESSION_TOKEN__', {{ value: {}, writable: false, configurable: false, enumerable: false }}); }}",
            serde_json::to_string(&session_token).expect("session token serializes")
        )
    });
    WebviewWindowBuilder::new(handle, "main", WebviewUrl::App("index.html".into()))
        .initialization_script(&initialization_script)
        .title("Fixmind")
        .inner_size(1180.0, 760.0)
        .min_inner_size(760.0, 560.0)
        .center()
        .theme(Some(Theme::Dark))
        .background_color(Color(8, 9, 13, 255))
        .build()
        .map(|_| ())
}

#[derive(Serialize)]
struct StartupStatus {
    state: String,
    category: String,
    message: Option<String>,
}

#[tauri::command]
fn startup_status() -> StartupStatus {
    StartupStatus {
        state: STARTUP_STATE
            .lock()
            .map(|state| (*state).to_string())
            .unwrap_or_else(|_| "failed".to_string()),
        category: STARTUP_CATEGORY
            .lock()
            .map(|category| (*category).to_string())
            .unwrap_or_else(|_| "startup".to_string()),
        message: STARTUP_ERROR.lock().ok().and_then(|error| error.clone()),
    }
}

#[tauri::command]
async fn retry_startup(app: tauri::AppHandle) {
    if current_startup_state() == "starting" {
        return;
    }
    set_startup_state("starting", None);
    SHUTTING_DOWN.store(true, Ordering::Release);
    let _ = tauri::async_runtime::spawn_blocking(stop_dashboard_process).await;
    SHUTTING_DOWN.store(false, Ordering::Release);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_title("Fixmind");
    }
    let port = DASHBOARD_PORT.load(Ordering::Acquire);
    if port == 0 {
        startup_failed(&app, "Restart Fixmind to retry startup.".to_string());
        return;
    }
    start_startup_sequence(app, port);
}

#[tauri::command]
fn restart_fixmind(app: tauri::AppHandle) {
    shutdown_dashboard(&app);
    app.restart();
}

fn current_startup_state() -> &'static str {
    STARTUP_STATE.lock().map(|state| *state).unwrap_or("failed")
}

#[cfg(not(debug_assertions))]
pub(crate) fn dashboard_stopped(handle: &tauri::AppHandle) {
    if current_startup_state() != "ready" {
        return;
    }
    startup_failed_as(
        handle,
        "server",
        "The dashboard stopped unexpectedly.".to_string(),
    );
    if let Some(window) = handle.get_webview_window("main") {
        if let Ok(startup_page) = app_page_url().parse() {
            let _ = window.navigate(startup_page);
        }
    }
}

#[cfg(not(debug_assertions))]
fn app_page_url() -> &'static str {
    if cfg!(windows) {
        "http://tauri.localhost/index.html"
    } else {
        "tauri://localhost/index.html"
    }
}

#[tauri::command]
fn open_logs(app: tauri::AppHandle) -> Result<(), String> {
    let log_file = desktop_log_path(&app)?;
    Command::new("explorer.exe")
        .arg(format!("/select,{}", log_file.display()))
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Could not open the Fixmind logs: {error}"))
}

#[tauri::command]
fn diagnostics_report(app: tauri::AppHandle) -> Result<String, String> {
    let status = startup_status();
    let log_file = desktop_log_path(&app)?;
    Ok(format!(
        "Fixmind startup diagnostics\nState: {}\nPort: {}\nData directory: {}\nLog file: {}\nError: {}",
        status.state,
        DASHBOARD_PORT.load(Ordering::Acquire),
        std::env::var("FIXMIND_DATA_DIR").unwrap_or_else(|_| "<default ~/.fixmind>".to_string()),
        log_file.display(),
        status.message.unwrap_or_else(|| "none".to_string()),
    ))
}

#[tauri::command]
fn updater_log(app: tauri::AppHandle, message: String) {
    write_desktop_log(&app, &format!("[updater] {}", message));
}

fn log_updater_setup(app: &tauri::AppHandle) {
    let endpoints = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|value| value.get("endpoints"))
        .cloned()
        .unwrap_or(serde_json::Value::Null);
    let configured = endpoints.as_array().is_some_and(|list| !list.is_empty())
        || endpoints.as_str().is_some_and(|text| !text.is_empty());
    write_desktop_log(
        app,
        &format!(
            "[updater] app version {}, updater endpoints configured: {}",
            app.package_info().version,
            configured,
        ),
    );
}

fn start_startup_sequence(handle: tauri::AppHandle, port: u16) {
    tauri::async_runtime::spawn(async move {
        if let Err(error) = start_dashboard(&handle, port) {
            return startup_failed(&handle, error);
        }
        let started =
            tauri::async_runtime::spawn_blocking(|| wait_for_dashboard(Duration::from_secs(10)))
                .await
                .unwrap_or(false);
        if !started {
            return startup_failed_as(
                &handle,
                "server",
                "The local workspace took too long to respond.".to_string(),
            );
        }
        let dashboard_url = format!("http://{DASHBOARD_HOST}:{port}")
            .parse()
            .expect("valid dashboard url");
        match handle.get_webview_window("main") {
            Some(window) => match window.navigate(dashboard_url) {
                Ok(_) => {
                    set_startup_state("ready", None);
                }
                Err(error) => startup_failed_as(
                    &handle,
                    "startup",
                    format!("Could not open the dashboard: {error}"),
                ),
            },
            None => startup_failed_as(
                &handle,
                "startup",
                "The Fixmind window is unavailable.".to_string(),
            ),
        }
    });
}

fn startup_failed(handle: &tauri::AppHandle, error: String) {
    let category = classify_startup_error(&error);
    startup_failed_as(handle, category, error);
}

fn startup_failed_as(handle: &tauri::AppHandle, category: &'static str, error: String) {
    write_desktop_log(handle, &error);
    set_startup_state("failed", Some(error));
    if let Ok(mut current) = STARTUP_CATEGORY.lock() {
        *current = category;
    }
}

fn set_startup_state(state: &'static str, error: Option<String>) {
    if let Ok(mut current) = STARTUP_STATE.lock() {
        *current = state;
    }
    if let Ok(mut current_error) = STARTUP_ERROR.lock() {
        *current_error = error;
    }
    if let Ok(mut category) = STARTUP_CATEGORY.lock() {
        *category = "startup";
    }
}

fn classify_startup_error(error: &str) -> &'static str {
    let lower = error.to_ascii_lowercase();
    if lower.contains("resource") || lower.contains("dashboard files") {
        "resources"
    } else if lower.contains("permission") || lower.contains("access is denied") {
        "permissions"
    } else if lower.contains("database") || lower.contains("sqlite") {
        "data"
    } else if lower.contains("sidecar") || lower.contains("fixmind server") {
        "server"
    } else {
        "startup"
    }
}

fn desktop_log_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| format!("Could not resolve the Fixmind log directory: {error}"))?;
    std::fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create the Fixmind log directory: {error}"))?;
    Ok(directory.join("desktop-server.log"))
}

fn write_desktop_log(app: &tauri::AppHandle, message: &str) {
    let Ok(log_file) = desktop_log_path(app) else {
        return;
    };
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_file) {
        let _ = writeln!(file, "{}", message.trim_end());
    }
}

#[cfg(test)]
mod tests {
    use super::classify_startup_error;

    #[test]
    fn startup_errors_are_classified_for_recovery_copy() {
        assert_eq!(
            classify_startup_error("Could not resolve packaged dashboard resources"),
            "resources"
        );
        assert_eq!(
            classify_startup_error("Permission denied while opening the database"),
            "permissions"
        );
        assert_eq!(classify_startup_error("SQLite database is corrupt"), "data");
        assert_eq!(classify_startup_error("bundled sidecar stopped"), "server");
    }
}
