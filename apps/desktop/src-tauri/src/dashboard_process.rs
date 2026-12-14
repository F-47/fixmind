#[cfg(debug_assertions)]
use std::env;
#[cfg(debug_assertions)]
use std::fs::OpenOptions;
use std::net::TcpListener;
#[cfg(any(not(debug_assertions), test))]
use std::path::Path;
#[cfg(debug_assertions)]
use std::path::PathBuf;
#[cfg(debug_assertions)]
use std::process::Command;
#[cfg(debug_assertions)]
use std::process::Stdio;
#[cfg(not(debug_assertions))]
use std::sync::atomic::AtomicBool;
use std::sync::{atomic::Ordering, Mutex};
#[cfg(not(debug_assertions))]
use std::time::Duration;

#[cfg(all(windows, debug_assertions))]
use std::os::windows::process::CommandExt;

#[cfg(not(debug_assertions))]
use tauri::path::BaseDirectory;
use tauri::Manager;
#[cfg(not(debug_assertions))]
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

#[cfg(not(debug_assertions))]
use crate::desktop_log_path;
use crate::{write_desktop_log, DASHBOARD_HOST, SESSION_TOKEN, SHUTTING_DOWN};

#[cfg(not(debug_assertions))]
pub(crate) static SIDECAR_READY: AtomicBool = AtomicBool::new(false);

#[cfg(debug_assertions)]
static DASHBOARD_PROCESS: Mutex<Option<std::process::Child>> = Mutex::new(None);
#[cfg(not(debug_assertions))]
static DASHBOARD_PROCESS: Mutex<Option<CommandChild>> = Mutex::new(None);

#[cfg(debug_assertions)]
fn dev_server_log_file(app: &tauri::AppHandle) -> Result<std::fs::File, String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| format!("Could not resolve the Fixmind log directory: {error}"))?;
    std::fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create the Fixmind log directory: {error}"))?;
    OpenOptions::new()
        .create(true)
        .append(true)
        .open(directory.join("dev-server.log"))
        .map_err(|error| format!("Could not open the dev server log: {error}"))
}

#[cfg(debug_assertions)]
fn find_cli_entry() -> Option<PathBuf> {
    // Under `npm run dev` the desktop inherits a PATH whose first entries are the
    // workspace's node_modules/.bin shims. Spawning `fixmind.cmd` there crashes
    // instantly: the shim resolves the CLI module relative to the process cwd
    // (src-tauri), where Node cannot find the fixmind package. Spawn node on the
    // workspace CLI entry directly so the dev server always matches the repo.
    let cli_entry = env::var_os("CARGO_MANIFEST_DIR")?;
    let cli_entry = PathBuf::from(cli_entry)
        .parent()?
        .parent()?
        .parent()?
        .join("packages")
        .join("core")
        .join("dist")
        .join("src")
        .join("cli.js");
    if cli_entry.is_file() {
        Some(cli_entry)
    } else {
        None
    }
}

#[cfg(test)]
mod find_cli_entry_tests {
    use super::find_cli_entry;

    #[cfg(windows)]
    #[test]
    fn resolves_the_workspace_cli_entry() {
        find_cli_entry().expect("workspace cli.js should exist after a build");
    }
}

#[cfg(debug_assertions)]
pub(crate) fn start_dashboard(app: &tauri::AppHandle, port: u16) -> Result<(), String> {
    let cli_entry = find_cli_entry().ok_or_else(|| {
        "Could not find packages/core/dist/src/cli.js. Run npm run build:server first.".to_string()
    })?;
    let mut command = Command::new("node");
    command.args(["--no-warnings"]).arg(&cli_entry);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let (session_name, session_value) = session_token_environment(
        SESSION_TOKEN
            .get()
            .ok_or("Desktop session token is unavailable.")?,
    );
    let server_log = dev_server_log_file(app)
        .map_err(|error| format!("Could not prepare the dev server log: {error}"))?;
    let error_log = server_log
        .try_clone()
        .map_err(|error| format!("Could not share the dev server log: {error}"))?;
    let child = command
        .args(development_dashboard_arguments(port))
        .env(session_name, session_value)
        .stdin(Stdio::null())
        .stdout(Stdio::from(server_log))
        .stderr(Stdio::from(error_log))
        .spawn()
        .map_err(|error| format!("Could not launch the Fixmind development dashboard: {error}"))?;
    *DASHBOARD_PROCESS
        .lock()
        .map_err(|_| "Dashboard process lock failed.")? = Some(child);
    Ok(())
}

#[cfg(not(debug_assertions))]
pub(crate) fn start_dashboard(app: &tauri::AppHandle, port: u16) -> Result<(), String> {
    let dashboard_directory = app
        .path()
        .resolve("dashboard", BaseDirectory::Resource)
        .map_err(|error| format!("Could not resolve packaged dashboard resources: {error}"))?;
    let log_file = desktop_log_path(app)?;
    let arguments = packaged_dashboard_arguments(port, &dashboard_directory, &log_file);
    let session_token = SESSION_TOKEN
        .get()
        .ok_or("Desktop session token is unavailable.")?;
    let (session_name, session_value) = session_token_environment(session_token);
    SIDECAR_READY.store(false, Ordering::Release);
    let (mut events, child) = app
        .shell()
        .sidecar("fixmind-server")
        .map_err(|error| format!("Could not resolve the bundled Fixmind server: {error}"))?
        .args(arguments)
        .env(session_name, session_value)
        .spawn()
        .map_err(|error| format!("Could not launch the bundled Fixmind server: {error}"))?;
    *DASHBOARD_PROCESS
        .lock()
        .map_err(|_| "Dashboard process lock failed.")? = Some(child);
    let log_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    let output = String::from_utf8_lossy(&bytes);
                    if is_ready_event(&output, port) {
                        SIDECAR_READY.store(true, Ordering::Release);
                    }
                    write_desktop_log(&log_handle, &output);
                }
                CommandEvent::Stderr(bytes) => {
                    write_desktop_log(&log_handle, &String::from_utf8_lossy(&bytes));
                }
                CommandEvent::Error(error) => write_desktop_log(&log_handle, &error),
                CommandEvent::Terminated(payload) => {
                    write_desktop_log(&log_handle, &format!("sidecar terminated: {payload:?}"));
                    if should_report_dashboard_exit(SHUTTING_DOWN.load(Ordering::Acquire)) {
                        if let Some(window) = log_handle.get_webview_window("main") {
                            let _ = window.set_title("Fixmind - dashboard stopped");
                        }
                        crate::dashboard_stopped(&log_handle);
                    }
                }
                _ => {}
            }
        }
    });
    Ok(())
}

#[cfg(any(not(debug_assertions), test))]
fn is_ready_event(line: &str, port: u16) -> bool {
    let Ok(event) = serde_json::from_str::<serde_json::Value>(line.trim()) else {
        return false;
    };
    event.get("event").and_then(|value| value.as_str()) == Some("ready")
        && event.get("url").and_then(|value| value.as_str())
            == Some(format!("http://{DASHBOARD_HOST}:{port}").as_str())
}

pub(crate) fn available_port() -> Result<u16, String> {
    let listener = TcpListener::bind((DASHBOARD_HOST, 0))
        .map_err(|error| format!("Could not reserve a dashboard port: {error}"))?;
    listener
        .local_addr()
        .map(|address| address.port())
        .map_err(|error| format!("Could not read the dashboard port: {error}"))
}

#[cfg(any(not(debug_assertions), test))]
fn packaged_dashboard_arguments(
    port: u16,
    dashboard_directory: &Path,
    log_file: &Path,
) -> Vec<String> {
    vec![
        "--port".to_string(),
        port.to_string(),
        "--dashboard-dir".to_string(),
        dashboard_directory.to_string_lossy().into_owned(),
        "--log-file".to_string(),
        log_file.to_string_lossy().into_owned(),
    ]
}

#[cfg(any(debug_assertions, test))]
fn development_dashboard_arguments(port: u16) -> [String; 4] {
    [
        "dashboard".to_string(),
        "--no-open".to_string(),
        "--port".to_string(),
        port.to_string(),
    ]
}

#[cfg(any(not(debug_assertions), test))]
fn should_report_dashboard_exit(shutting_down: bool) -> bool {
    !shutting_down
}

fn session_token_environment(token: &str) -> (&'static str, String) {
    ("FIXMIND_SESSION_TOKEN", token.to_string())
}

pub(crate) fn generate_session_token() -> String {
    rand::random::<[u8; 32]>()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

#[cfg(all(windows, debug_assertions))]
pub(crate) fn stop_dashboard_process() {
    if let Ok(mut process) = DASHBOARD_PROCESS.lock() {
        if let Some(mut child) = process.take() {
            // The node CLI starts the dashboard server as its own child, which survives a direct kill.
            let _ = Command::new("taskkill")
                .args(["/T", "/F", "/PID", &child.id().to_string()])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .output();
            let _ = child.wait();
        }
    }
}

#[cfg(all(not(windows), debug_assertions))]
pub(crate) fn stop_dashboard_process() {
    if let Ok(mut process) = DASHBOARD_PROCESS.lock() {
        if let Some(mut child) = process.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[cfg(not(debug_assertions))]
pub(crate) fn stop_dashboard_process() {
    let child = DASHBOARD_PROCESS
        .lock()
        .ok()
        .and_then(|mut process| process.take());
    if let Some(mut child) = child {
        let _ = child.write(b"shutdown\n");
        std::thread::sleep(Duration::from_millis(500));
        let _ = child.kill();
    }
}

pub(crate) fn shutdown_dashboard(app: &tauri::AppHandle) {
    SHUTTING_DOWN.store(true, Ordering::Release);
    stop_dashboard_process();
    write_desktop_log(app, "dashboard shutdown completed");
}

#[cfg(test)]
mod tests {
    use std::net::TcpListener;
    use std::path::Path;

    use super::{
        available_port, development_dashboard_arguments, generate_session_token, is_ready_event,
        packaged_dashboard_arguments, session_token_environment, should_report_dashboard_exit,
    };

    #[test]
    fn accepts_only_the_ready_event_for_the_reserved_port() {
        assert!(is_ready_event(
            "{\"event\":\"ready\",\"url\":\"http://127.0.0.1:4321\"}\n",
            4321
        ));
        assert!(!is_ready_event(
            "{\"event\":\"ready\",\"url\":\"http://127.0.0.1:9999\"}",
            4321
        ));
        assert!(!is_ready_event("starting", 4321));
    }

    #[test]
    fn packaged_sidecar_arguments_preserve_paths_and_port() {
        let arguments = packaged_dashboard_arguments(
            45_678,
            Path::new(r"C:\Program Files\Fixmind\dashboard"),
            Path::new(r"C:\Users\Test User\logs\desktop-server.log"),
        );
        assert_eq!(
            arguments,
            vec![
                "--port",
                "45678",
                "--dashboard-dir",
                r"C:\Program Files\Fixmind\dashboard",
                "--log-file",
                r"C:\Users\Test User\logs\desktop-server.log",
            ]
        );
    }

    #[test]
    fn development_sidecar_arguments_keep_cli_debug_contract() {
        assert_eq!(
            development_dashboard_arguments(4317),
            ["dashboard", "--no-open", "--port", "4317"]
        );
    }

    #[test]
    fn dynamic_port_selection_does_not_reuse_an_occupied_port() {
        let occupied = TcpListener::bind(("127.0.0.1", 0)).expect("reserve test port");
        let occupied_port = occupied.local_addr().expect("read test port").port();
        let selected = available_port().expect("select available port");
        assert_ne!(selected, occupied_port);
    }

    #[test]
    fn generated_session_tokens_are_unlogged_shape_safe_credentials() {
        let token = generate_session_token();
        assert_eq!(token.len(), 64);
        assert!(token.bytes().all(|byte| byte.is_ascii_hexdigit()));
    }

    #[test]
    fn session_token_is_passed_only_through_the_private_environment_name() {
        assert_eq!(
            session_token_environment("secret-token"),
            ("FIXMIND_SESSION_TOKEN", "secret-token".to_string())
        );
    }

    #[test]
    fn dashboard_crash_is_reported_only_when_not_shutting_down() {
        assert!(should_report_dashboard_exit(false));
        assert!(!should_report_dashboard_exit(true));
    }
}
