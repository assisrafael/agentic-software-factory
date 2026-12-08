//! Client tests against a fake local server that answers with sample
//! responses shaped like docs/factory-control-api.schema.json.

use factory_control_core::*;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::thread;

const TOKEN: &str = "s3cret-token-value";

const HEALTH: &str = r#"{"status":"ok","server":"sf-engine","api_version":"v1","extra":1}"#;
const DISPATCHER: &str = r#"{"running":true,"paused":false,"heartbeatAge":2.5}"#;
const DONE: &str = r#"{"ok":true,"message":"done"}"#;

/// Serves requests until the process ends. `version` goes into /v2/health.
fn serve(version: &'static str) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            thread::spawn(move || {
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let path = line.split_whitespace().nth(1).unwrap_or("").to_string();
                let mut auth = String::new();
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).unwrap_or(0) == 0 || h.trim().is_empty() {
                        break;
                    }
                    if h.to_ascii_lowercase().starts_with("authorization:") {
                        auth = h[14..].trim().to_string();
                    }
                }
                let (status, body) = if auth != format!("Bearer {TOKEN}") {
                    // A server that wrongly echoes the header must not leak it through the client.
                    (
                        401,
                        format!(r#"{{"error":"unauthorized","message":"bad {auth}"}}"#),
                    )
                } else {
                    match path.as_str() {
                        "/v2/health" => (200, HEALTH.replace("v1", version)),
                        "/v2/dispatcher" => (200, DISPATCHER.to_string()),
                        "/v2/tasks/ok/retry" => (200, DONE.to_string()),
                        "/v2/tasks/bad/retry" => (200, r#"{"nope":true}"#.to_string()),
                        "/v2/tasks/boom/retry" => (
                            500,
                            r#"{"error":"internal_error","message":"internal error"}"#.to_string(),
                        ),
                        _ => (
                            404,
                            r#"{"error":"not_found","message":"unknown task"}"#.to_string(),
                        ),
                    }
                };
                let reason = if status == 200 { "OK" } else { "Err" };
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
            });
        }
    });
    port
}

fn client(port: u16, token: &str) -> Client {
    Client::new(ConnectionSettings::new("127.0.0.1", port, token))
}

#[test]
fn health_and_dispatcher_state_decode() {
    let c = client(serve("v1"), TOKEN);
    assert_eq!(c.check_version().unwrap().server, "sf-engine");
    let d = c.dispatcher().unwrap();
    assert!(d.running && !d.paused);
    assert_eq!(d.heartbeat_age, Some(2.5));
    assert!(c.task_action("ok", TaskAction::Retry).unwrap().ok);
}

#[test]
fn wrong_token_closed_port_and_old_version_differ() {
    let port = serve("v2");
    let wrong = client(port, "nope").health().unwrap_err();
    assert_eq!(wrong, ClientError::Unauthorized);

    let closed = {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        l.local_addr().unwrap().port()
    };
    let unreachable = client(closed, TOKEN).health().unwrap_err();
    assert!(matches!(unreachable, ClientError::Unreachable { .. }));

    let version = client(port, TOKEN).check_version().unwrap_err();
    assert!(matches!(version, ClientError::UnsupportedVersion { ref found, .. } if found == "v2"));

    let messages = [
        wrong.to_string(),
        unreachable.to_string(),
        version.to_string(),
    ];
    assert!(messages[0] != messages[1] && messages[1] != messages[2] && messages[0] != messages[2]);
}

#[test]
fn bad_data_not_found_and_server_errors() {
    let c = client(serve("v1"), TOKEN);
    assert!(matches!(
        c.task_action("bad", TaskAction::Retry).unwrap_err(),
        ClientError::BadData(_)
    ));
    assert!(matches!(
        c.task_action("missing", TaskAction::Retry).unwrap_err(),
        ClientError::NotFound(_)
    ));
    assert!(matches!(
        c.task_action("boom", TaskAction::Retry).unwrap_err(),
        ClientError::Server { status: 500, .. }
    ));
}

#[test]
fn token_never_shows_in_errors_or_debug() {
    let port = serve("v1");
    let c = client(port, TOKEN);
    assert!(!format!("{c:?}").contains(TOKEN));
    assert!(!format!("{:?}", c.settings()).contains(TOKEN));
    let closed = {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        l.local_addr().unwrap().port()
    };
    let errors = [
        client(port, "other").health().unwrap_err(),
        client(closed, TOKEN).health().unwrap_err(),
        c.task_action("bad", TaskAction::Retry).unwrap_err(),
    ];
    for e in errors {
        assert!(!e.to_string().contains(TOKEN));
        assert!(!format!("{e:?}").contains(TOKEN));
    }
}
