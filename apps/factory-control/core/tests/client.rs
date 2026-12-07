//! Client tests against a fake local server that answers with sample
//! responses shaped like docs/factory-control-api.schema.json.

use factory_control_core::*;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::thread;

const TOKEN: &str = "s3cret-token-value";

const HEALTH: &str = r#"{"status":"ok","server":"sf-engine","api_version":"v1","extra":1}"#;
const PROJECTS: &str = r#"{"projects":[{"id":"APP","name":"factory-control-app","title":"Control app","status":"active","priority":"high"}]}"#;
const TASKS: &str = r#"{"tasks":[{"name":"APP-0013-x","title":"X","project":"APP","status":"doing"},{"name":"adhoc","title":"A","project":"","status":"todo"}]}"#;
const TASK: &str = r##"{"kind":"task","name":"APP-0013-x","title":"X","project":"APP","frontmatter":{"status":"doing"},"body":"# X","updated":1765000000000,
"canDone":false,"phase":"building","waitsFor":["APP-0001"],"checkFailing":"",
"records":[{"a":1}],"timeline":[{"at":1.5,"source":"log","text":"hi"}],
"facts":{"reason":"","detail":"","rounds":{"rework":0,"ci":1,"conflict":0},"retries":0,"tokens":10,"cost":null,"lastRun":"","review":null,"audit":null,"runs":[{"role":"builder","tokens":5,"cost":0.5}]},
"actions":["retry"]}"##;
const PROJECT: &str = r#"{"kind":"project","name":"factory-control-app","title":"Control app","project":"APP","frontmatter":{},"body":"b","updated":1,"projectActions":["pause"]}"#;
const GRAPH: &str = r#"{"nodes":[{"id":"task:a","type":"task","label":"a"},{"id":"task:b","type":"task","label":"b"}],"edges":[{"from":"task:a","to":"task:b","type":"depends_on","dangling":true}],"computedAt":"2026-12-07T10:00:00Z"}"#;
const COUNTS: &str =
    r#"{"total":2,"doing":1,"review":0,"blocked":0,"todo":1,"done":0,"cancelled":0}"#;

fn dashboard() -> String {
    format!(
        r#"{{"at":1,"usageLimits":[],"usageHold":"","box":null,"running":true,"paused":false,"heartbeatAge":2,"maxAgents":"1","builders":1,"reviewers":0,
"agents":{{"total":1}},"counts":{c},
"projects":[{{"id":"APP","name":"app","status":"active","priority":"high","planning":"","counts":{c},"workSeconds":10,"goal":"g","milestones":"",
"cost":{{"usd":1.5,"maxUsd":null,"tokens":100,"maxTokens":null,"remaining":null,"share":null,"perDay":[{{"day":"2026-12-07","usd":1.5}}]}}}}],
"estimate":null,
"rows":[{{"name":"APP-0013-x","project":"APP","status":"doing","phase":"p","stage":"s","assignee":"agent","rank":1,"conflict":"","humanMerge":"","verdict":"","merge":"","overlap":"","unmet":"","last":"","blockedReason":"","info":"","stats":"","workSeconds":5,"review":{{"mustFix":0,"nits":1,"rounds":[]}},"records":[]}}],
"heldPrs":[{{"task":"t","project":"APP","pr":"PR 1","ci":"green","verdict":"ok","why":"","paths":"","queued":false}}],
"weekly":{{}},"attention":["look"],"attentionItems":[{{"text":"t","action":"a","kind":"task","target":"x","pr":""}}],"notes":[],"logTail":["l"],"totals":"t"}}"#,
        c = COUNTS
    )
}

/// Serves requests until the process ends. `version` goes into /v1/health.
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
                        "/v1/health" => (200, HEALTH.replace("v1", version)),
                        "/v1/dashboard" => (200, dashboard()),
                        "/v1/graph" => (200, GRAPH.to_string()),
                        "/v1/projects" => (200, PROJECTS.to_string()),
                        "/v1/tasks" => (200, TASKS.to_string()),
                        "/v1/tasks/APP-0013" => (200, TASK.to_string()),
                        "/v1/projects/APP" => (200, PROJECT.to_string()),
                        "/v1/tasks/bad" => (200, r#"{"nope":true}"#.to_string()),
                        "/v1/tasks/boom" => (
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
fn every_read_route_decodes() {
    let c = client(serve("v1"), TOKEN);
    assert_eq!(c.check_version().unwrap().server, "sf-engine");
    let d = c.dashboard().unwrap();
    assert!(d.running);
    assert_eq!(d.counts.total, 2.0);
    assert_eq!(d.projects[0].cost.per_day[0].usd, 1.5);
    assert_eq!(d.rows[0].review.nits, 1.0);
    assert_eq!(d.attention_items[0].kind, "task");
    assert!(d.box_info.is_none());
    let g = c.graph().unwrap();
    assert_eq!(g.edges[0].kind, "depends_on");
    assert!(g.edges[0].dangling && !g.edges[0].computed);
    assert_eq!(c.projects().unwrap().projects[0].id, "APP");
    assert_eq!(c.tasks().unwrap().tasks[1].project, "");
    let t = c.task("APP-0013").unwrap();
    assert_eq!(t.kind, DetailKind::Task);
    assert_eq!(t.waits_for, ["APP-0001"]);
    assert_eq!(t.facts.unwrap().runs[0].cost, Some(0.5));
    let p = c.project("APP").unwrap();
    assert_eq!(p.kind, DetailKind::Project);
    assert_eq!(p.project_actions, ["pause"]);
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
        c.task("bad").unwrap_err(),
        ClientError::BadData(_)
    ));
    assert!(matches!(
        c.task("missing").unwrap_err(),
        ClientError::NotFound(_)
    ));
    assert!(matches!(
        c.task("boom").unwrap_err(),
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
        c.task("bad").unwrap_err(),
    ];
    for e in errors {
        assert!(!e.to_string().contains(TOKEN));
        assert!(!format!("{e:?}").contains(TOKEN));
    }
}
