use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use tauri_plugin_notification::NotificationExt;

use crate::{DASHBOARD_HOST, DASHBOARD_PORT, SESSION_TOKEN, SHUTTING_DOWN};

const DUE_POLL_FIRST: Duration = Duration::from_secs(60);
const DUE_POLL_INTERVAL: Duration = Duration::from_secs(15 * 60);

#[cfg(debug_assertions)]
fn dashboard_ready() -> bool {
    let Some(body) = http_get("/api/health", None) else {
        return false;
    };
    is_fixmind_health_body(&body)
}

#[cfg(any(debug_assertions, test))]
fn is_fixmind_health_body(body: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|value| value.get("service")?.as_str().map(str::to_owned))
        .as_deref()
        == Some("fixmind-dashboard")
}

pub(crate) fn poll_due_reviews(app: tauri::AppHandle) {
    std::thread::sleep(DUE_POLL_FIRST);
    let mut last_due: Option<u64> = None;
    while !SHUTTING_DOWN.load(Ordering::Acquire) {
        if dashboard_started() {
            if let Some(due) = fetch_due_count() {
                let should_notify = due > 0 && last_due.map(|last| due > last).unwrap_or(true);
                if should_notify {
                    let _ = app
                        .notification()
                        .builder()
                        .title("Fixmind")
                        .body(format!(
                            "{due} lesson{} due for review.",
                            if due == 1 { "" } else { "s are" }
                        ))
                        .show();
                }
                last_due = Some(due);
            }
        }
        std::thread::sleep(DUE_POLL_INTERVAL);
    }
}

fn fetch_due_count() -> Option<u64> {
    let session_token = SESSION_TOKEN.lock().ok()?.clone();
    let body = http_get("/api/dashboard?limit=1", Some(&session_token))?;
    let value: serde_json::Value = serde_json::from_str(&body).ok()?;
    value.get("summary")?.get("due")?.as_u64()
}

fn http_get(path: &str, session_token: Option<&str>) -> Option<String> {
    if DASHBOARD_PORT.load(Ordering::Acquire) == 0 {
        return None;
    }
    let mut stream = TcpStream::connect_timeout(&socket_addr(), Duration::from_millis(500)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    stream
        .set_write_timeout(Some(Duration::from_secs(5)))
        .ok()?;
    let authorization = session_token
        .map(|token| format!("Authorization: Bearer {token}\r\n"))
        .unwrap_or_default();
    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: {DASHBOARD_HOST}:{}\r\n{authorization}Accept: application/json\r\nConnection: close\r\n\r\n",
        DASHBOARD_PORT.load(Ordering::Acquire)
    );
    stream.write_all(request.as_bytes()).ok()?;
    let mut raw = String::new();
    stream.read_to_string(&mut raw).ok()?;
    response_body(&raw)
}

fn response_body(response: &str) -> Option<String> {
    let (headers, body) = response.split_once("\r\n\r\n")?;
    let status = headers.lines().next()?.split_whitespace().nth(1)?;
    if status != "200" {
        return None;
    }
    if headers
        .lines()
        .any(|line| line.eq_ignore_ascii_case("transfer-encoding: chunked"))
    {
        return decode_chunked_body(body);
    }
    Some(body.to_string())
}

fn decode_chunked_body(encoded: &str) -> Option<String> {
    let mut remaining = encoded.as_bytes();
    let mut decoded = Vec::new();
    loop {
        let line_end = remaining.windows(2).position(|pair| pair == b"\r\n")?;
        let size_line = std::str::from_utf8(&remaining[..line_end]).ok()?;
        let size = usize::from_str_radix(size_line.split(';').next()?.trim(), 16).ok()?;
        remaining = &remaining[line_end + 2..];
        if size == 0 {
            return String::from_utf8(decoded).ok();
        }
        decoded.extend_from_slice(remaining.get(..size)?);
        remaining = remaining.get(size..)?.strip_prefix(b"\r\n")?;
    }
}

// Anything on the port can fake /api/health; only our own sidecar can write its stdout.
#[cfg(not(debug_assertions))]
fn dashboard_started() -> bool {
    crate::dashboard_process::SIDECAR_READY.load(Ordering::Acquire)
}

#[cfg(debug_assertions)]
fn dashboard_started() -> bool {
    dashboard_ready()
}

pub(crate) fn wait_for_dashboard(timeout: Duration) -> bool {
    let start = Instant::now();
    while start.elapsed() < timeout {
        if dashboard_started() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    false
}

fn socket_addr() -> std::net::SocketAddr {
    (DASHBOARD_HOST, DASHBOARD_PORT.load(Ordering::Acquire))
        .to_socket_addrs()
        .expect("valid dashboard address")
        .next()
        .expect("dashboard address exists")
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::{is_fixmind_health_body, response_body, wait_for_dashboard};
    use crate::DASHBOARD_PORT;

    #[test]
    fn reads_chunked_json_response() {
        let response = concat!(
            "HTTP/1.1 200 OK\r\n",
            "Content-Type: application/json\r\n",
            "Transfer-Encoding: chunked\r\n\r\n",
            "a\r\n{\"due\":12}\r\n0\r\n\r\n",
        );
        assert_eq!(response_body(response).as_deref(), Some("{\"due\":12}"));
    }

    #[test]
    fn rejects_unsuccessful_response() {
        let response = "HTTP/1.1 500 Internal Server Error\r\nContent-Length: 2\r\n\r\n{}";
        assert_eq!(response_body(response), None);
    }

    #[test]
    fn health_identity_rejects_unrelated_local_servers() {
        assert!(is_fixmind_health_body(r#"{"service":"fixmind-dashboard"}"#));
        assert!(!is_fixmind_health_body(r#"{"service":"other"}"#));
        assert!(!is_fixmind_health_body("not-json"));
    }

    #[test]
    fn readiness_timeout_rejects_a_port_without_the_fixmind_service() {
        DASHBOARD_PORT.store(1, std::sync::atomic::Ordering::Release);
        assert!(!wait_for_dashboard(Duration::from_millis(5)));
        DASHBOARD_PORT.store(0, std::sync::atomic::Ordering::Release);
    }
}
