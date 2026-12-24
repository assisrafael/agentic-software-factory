//! Write requests against a fake server that records what it receives.

use factory_control_core::*;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::thread;

const TOKEN: &str = "s3cret-token-value";

type Seen = Arc<Mutex<Vec<(String, String, String)>>>; // method, path, body

fn serve() -> (u16, Seen) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen: Seen = Arc::default();
    let log = seen.clone();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let log = log.clone();
            thread::spawn(move || {
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let mut parts = line.split_whitespace();
                let method = parts.next().unwrap_or("").to_string();
                let path = parts.next().unwrap_or("").to_string();
                let (mut auth, mut len, mut ctype) = (String::new(), 0usize, String::new());
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).unwrap_or(0) == 0 || h.trim().is_empty() {
                        break;
                    }
                    let l = h.to_ascii_lowercase();
                    if l.starts_with("authorization:") {
                        auth = h[14..].trim().to_string();
                    } else if l.starts_with("content-length:") {
                        len = h[15..].trim().parse().unwrap_or(0);
                    } else if l.starts_with("content-type:") {
                        ctype = h[13..].trim().to_string();
                    }
                }
                let mut body = vec![0u8; len];
                reader.read_exact(&mut body).unwrap();
                let body = String::from_utf8(body).unwrap();
                log.lock()
                    .unwrap()
                    .push((method.clone(), path.clone(), format!("{ctype}|{body}")));
                let (status, out) = if auth != format!("Bearer {TOKEN}") {
                    (
                        401,
                        r#"{"error":"unauthorized","message":"no"}"#.to_string(),
                    )
                } else if method != "POST" {
                    (
                        405,
                        r#"{"error":"method_not_allowed","message":"no"}"#.to_string(),
                    )
                } else {
                    match path.as_str() {
                        "/v2/tasks" if body.contains("\"dup\"") => (
                            409,
                            format!(
                                r#"{{"error":"refused","message":"task exists, token {TOKEN}"}}"#
                            ),
                        ),
                        "/v2/tasks" if body.contains("\"title\":\"\"") => (
                            400,
                            r#"{"error":"invalid_request","message":"title is required"}"#.into(),
                        ),
                        "/v2/tasks" => (
                            200,
                            r#"{"ok":true,"message":"added","task":"APP-0001-x"}"#.into(),
                        ),
                        "/v2/set-field" if body.contains("\"bogus\"") => (
                            409,
                            r#"{"error":"refused","message":"value not allowed"}"#.into(),
                        ),
                        "/v2/set-field"
                        | "/v2/tasks/APP-0001-x/retry"
                        | "/v2/projects/APP/approve" => {
                            (200, r#"{"ok":true,"message":"done"}"#.into())
                        }
                        "/v2/projects" => (
                            200,
                            r#"{"ok":true,"message":"drafted","project":"APP"}"#.into(),
                        ),
                        "/v2/tasks/APP-0001-x/cancel" => (
                            409,
                            r#"{"error":"refused","message":"task has a live agent"}"#.into(),
                        ),
                        _ => (
                            404,
                            r#"{"error":"not_found","message":"unknown task"}"#.into(),
                        ),
                    }
                };
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
                    out.len()
                );
            });
        }
    });
    (port, seen)
}

fn client(port: u16) -> Client {
    Client::new(ConnectionSettings::new("127.0.0.1", port, TOKEN))
}

#[test]
fn add_task_sends_only_set_fields_and_decodes() {
    let (port, seen) = serve();
    let c = client(port);
    let added = c
        .add_task(&NewTask {
            title: "T".into(),
            goal: Some("G".into()),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(added.task, "APP-0001-x");
    let s = seen.lock().unwrap();
    assert_eq!(s[0].0, "POST");
    assert_eq!(s[0].2, r#"application/json|{"title":"T","goal":"G"}"#);
}

#[test]
fn refusal_carries_the_engine_text_without_the_token() {
    let (port, _) = serve();
    let err = client(port)
        .add_task(&NewTask {
            title: "dup".into(),
            ..Default::default()
        })
        .unwrap_err();
    assert_eq!(
        err,
        ClientError::Refused("task exists, token <hidden>".into())
    );
    assert_eq!(err.to_string(), "task exists, token <hidden>");
}

#[test]
fn invalid_body_is_its_own_error() {
    let (port, _) = serve();
    let err = client(port).add_task(&NewTask::default()).unwrap_err();
    assert!(matches!(err, ClientError::Invalid(m) if m == "title is required"));
}

#[test]
fn set_field_sends_the_documented_body() {
    let (port, seen) = serve();
    let c = client(port);
    assert!(
        c.set_field(FieldTarget::Project, "APP", "priority", "high")
            .unwrap()
            .ok
    );
    assert_eq!(
        seen.lock().unwrap()[0].2,
        r#"application/json|{"field":"priority","kind":"project","name":"APP","value":"high"}"#
    );
    let err = c
        .set_field(FieldTarget::Task, "t", "merge", "bogus")
        .unwrap_err();
    assert_eq!(err, ClientError::Refused("value not allowed".into()));
}

#[test]
fn draft_project_and_project_actions() {
    let (port, seen) = serve();
    let c = client(port);
    let d = c
        .draft_project(&NewProject {
            name: "app".into(),
            id: "APP".into(),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(d.project, "APP");
    assert_eq!(
        seen.lock().unwrap()[0].2,
        r#"application/json|{"name":"app","id":"APP"}"#
    );
    assert_eq!(
        c.project_action("APP", ProjectAction::Approve)
            .unwrap()
            .message,
        "done"
    );
    assert_eq!(seen.lock().unwrap()[1].1, "/v2/projects/APP/approve");
    assert_eq!(seen.lock().unwrap()[1].2, "|");
    assert!(matches!(
        c.project_action("nope", ProjectAction::Done),
        Err(ClientError::NotFound(_))
    ));
}

#[test]
fn task_actions_decode_success_and_refusal() {
    let (port, seen) = serve();
    let c = client(port);
    assert!(c.task_action("APP-0001-x", TaskAction::Retry).unwrap().ok);
    assert_eq!(seen.lock().unwrap()[0].1, "/v2/tasks/APP-0001-x/retry");
    assert_eq!(
        c.task_action("APP-0001-x", TaskAction::Cancel).unwrap_err(),
        ClientError::Refused("task has a live agent".into())
    );
}

#[test]
fn wrong_token_on_a_write_is_unauthorized() {
    let (port, _) = serve();
    let c = Client::new(ConnectionSettings::new("127.0.0.1", port, "bad"));
    assert_eq!(
        c.task_action("x", TaskAction::Done).unwrap_err(),
        ClientError::Unauthorized
    );
}
