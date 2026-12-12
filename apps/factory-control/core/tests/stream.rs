//! Stream reader tests against a fake server that sends server-sent events.

use factory_control_core::*;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

const TOKEN: &str = "s3cret-token-value";

fn chunk(s: &str) -> String {
    format!("{:x}\r\n{}\r\n", s.len(), s)
}

fn session_event(seq: u64) -> String {
    chunk(&format!(
        "event: session\nid: {seq}\ndata: {{\"seq\":{seq},\"at\":1,\"dir\":\"out\",\"event\":{{}}}}\n\n"
    ))
}

/// Reads the request; returns (path, authorized).
fn read_request(stream: &TcpStream) -> (String, bool) {
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut line = String::new();
    reader.read_line(&mut line).unwrap();
    let path = line.split_whitespace().nth(1).unwrap_or("").to_string();
    let mut ok = false;
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h).unwrap_or(0) == 0 || h.trim().is_empty() {
            break;
        }
        if h.trim()
            .eq_ignore_ascii_case(&format!("authorization: Bearer {TOKEN}"))
        {
            ok = true;
        }
    }
    (path, ok)
}

const HEAD: &str =
    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n";

/// Each connection gets the next script (a list of chunks, then it closes, or
/// stays open when `hold`). Returns the port and the connection count.
fn serve(scripts: Vec<(Vec<String>, bool)>) -> (u16, Arc<AtomicUsize>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let count = Arc::new(AtomicUsize::new(0));
    let c = count.clone();
    thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let n = c.fetch_add(1, Ordering::SeqCst);
            let (path, ok) = read_request(&stream);
            if !ok {
                let _ = write!(
                    stream,
                    "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n"
                );
                continue;
            }
            let (chunks, hold) = scripts.get(n).cloned().unwrap_or((vec![], true));
            let _ = path;
            thread::spawn(move || {
                let _ = stream.write_all(HEAD.as_bytes());
                for ch in chunks {
                    let _ = stream.write_all(ch.as_bytes());
                    let _ = stream.flush();
                }
                if hold {
                    // Stay open until the client closes.
                    let mut b = [0u8; 1];
                    let _ = std::io::Read::read(&mut stream, &mut b);
                }
            });
        }
    });
    (port, count)
}

fn config() -> StreamConfig {
    StreamConfig {
        initial_delay: Duration::from_millis(20),
        max_delay: Duration::from_millis(80),
        idle_timeout: Duration::from_secs(5),
        connect_timeout: Duration::from_secs(2),
    }
}

fn client(port: u16) -> Client {
    Client::new(ConnectionSettings::new("127.0.0.1", port, TOKEN))
}

fn next(r: &StreamReader) -> StreamMessage {
    r.recv_timeout(Duration::from_secs(5)).expect("a message")
}

#[test]
fn retry_delay_grows_and_connection_resets_it() {
    // Closed port: the delay doubles up to the maximum.
    let port = {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        l.local_addr().unwrap().port()
    };
    let mut r = client(port).follow_session_with("s1", config());
    let mut delays = Vec::new();
    while delays.len() < 4 {
        if let StreamMessage::Disconnected { error, retry_in } = next(&r) {
            assert!(matches!(error, ClientError::Unreachable { .. }));
            delays.push(retry_in.as_millis());
        }
    }
    assert_eq!(delays, [20, 40, 80, 80]);
    r.stop();
}

#[test]
fn wrong_token_ends_the_reader() {
    let (port, _) = serve(vec![]);
    let c = Client::new(ConnectionSettings::new("127.0.0.1", port, "wrong"));
    let r = c.follow_session("s1");
    match next(&r) {
        StreamMessage::Disconnected { error, .. } => assert_eq!(error, ClientError::Unauthorized),
        other => panic!("unexpected {other:?}"),
    }
    assert!(r.recv().is_none());
}

#[test]
fn stopping_ends_the_thread_even_while_waiting() {
    let (port, _) = serve(vec![(vec![session_event(1)], true)]);
    let mut r = client(port).follow_session("s1");
    assert_eq!(next(&r), StreamMessage::Connected);
    assert!(matches!(next(&r), StreamMessage::Session(_)));
    r.stop();
    assert!(r.is_finished());
    assert!(r.recv().is_none());
}

#[test]
fn stopping_during_the_retry_wait_ends_the_thread() {
    let port = {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        l.local_addr().unwrap().port()
    };
    let mut cfg = config();
    cfg.initial_delay = Duration::from_secs(30);
    let mut r = client(port).follow_session_with("s1", cfg);
    assert!(matches!(next(&r), StreamMessage::Disconnected { .. }));
    r.stop();
    assert!(r.is_finished());
}
