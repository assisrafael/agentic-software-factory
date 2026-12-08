//! Readers for the two server-sent event streams of the control server: the
//! dispatcher log (`/v1/log/stream`) and the change events (`/v1/events`).
//!
//! A reader runs on its own thread, sends what arrives over a channel, and
//! reconnects with a growing delay when the connection drops. Stopping it
//! closes the socket and ends the thread.
//!
//! The streams use a plain HTTP/1.1 request written by hand on a TCP socket
//! (not the blocking client): a stop request must interrupt a read that waits
//! for the next line, and the HTTP client only offers a total body timeout.

use crate::client::{Client, ConnectionSettings};
use crate::error::ClientError;
use crate::session::{SessionEvent, SessionInfo};
use serde::Deserialize;
use std::collections::VecDeque;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

/// How many shown log lines are remembered to avoid repeating them after a
/// reconnect. The server replays 200 lines on connect.
const REMEMBERED_LINES: usize = 1000;

/// One change event, as the server sends it. `name` is set for `task` and
/// `project` events.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ChangeEvent {
    pub kind: String,
    #[serde(default)]
    pub name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LogLine {
    line: String,
}

/// What a reader sends to its owner.
#[derive(Debug, Clone, PartialEq)]
pub enum StreamMessage {
    /// The connection is open. After a reconnect the app should refetch what
    /// it shows: events are not replayed.
    Connected,
    /// A new line of the dispatcher log, never one already sent.
    Log(String),
    Change(ChangeEvent),
    /// A new event of a session stream, never one already sent (also not
    /// after a reconnect).
    Session(SessionEvent),
    /// The session ended; its stream is closed and the reader finishes.
    SessionEnded(SessionInfo),
    /// The connection dropped or could not be made; the next try comes after
    /// `retry_in`.
    Disconnected {
        error: ClientError,
        retry_in: Duration,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StreamKind {
    Log,
    Events,
    /// The events of one session (the id is given to `follow_session`).
    Session,
}

#[derive(Debug, Clone)]
pub struct StreamConfig {
    /// Delay before the first reconnect; doubles per failed try.
    pub initial_delay: Duration,
    pub max_delay: Duration,
    /// A connection that sends nothing (not even a keep-alive, which the
    /// server sends every 15 s) for this long counts as dropped.
    pub idle_timeout: Duration,
    pub connect_timeout: Duration,
}

impl Default for StreamConfig {
    fn default() -> Self {
        Self {
            initial_delay: Duration::from_secs(1),
            max_delay: Duration::from_secs(30),
            idle_timeout: Duration::from_secs(45),
            connect_timeout: Duration::from_secs(5),
        }
    }
}

/// Handle of a running reader. Dropping it stops the reader.
pub struct StreamReader {
    rx: Receiver<StreamMessage>,
    stop: Arc<AtomicBool>,
    socket: Arc<Mutex<Option<TcpStream>>>,
    handle: Option<JoinHandle<()>>,
}

impl StreamReader {
    /// Waits for the next message. `None` when the reader has ended (it was
    /// stopped, or the server refused the token).
    pub fn recv(&self) -> Option<StreamMessage> {
        self.rx.recv().ok()
    }

    pub fn recv_timeout(&self, timeout: Duration) -> Result<StreamMessage, RecvTimeoutError> {
        self.rx.recv_timeout(timeout)
    }

    pub fn try_recv(&self) -> Option<StreamMessage> {
        self.rx.try_recv().ok()
    }

    /// Stops the reader and waits until its thread has ended.
    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(s) = self.socket.lock().unwrap().as_ref() {
            let _ = s.shutdown(Shutdown::Both);
        }
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }

    pub fn is_finished(&self) -> bool {
        self.handle.as_ref().is_none_or(|h| h.is_finished())
    }
}

impl Drop for StreamReader {
    fn drop(&mut self) {
        self.stop();
    }
}

impl Client {
    /// Follows the dispatcher log.
    pub fn follow_log(&self) -> StreamReader {
        self.follow(StreamKind::Log, StreamConfig::default())
    }

    /// Follows the change events.
    pub fn follow_events(&self) -> StreamReader {
        self.follow(StreamKind::Events, StreamConfig::default())
    }

    /// Follows the events of a session. After a reconnect it resumes after
    /// the last event received, and never sends one twice.
    pub fn follow_session(&self, id: &str) -> StreamReader {
        self.follow_session_with(id, StreamConfig::default())
    }

    pub fn follow_session_with(&self, id: &str, config: StreamConfig) -> StreamReader {
        self.spawn_reader(StreamKind::Session, Some(id.to_string()), config)
    }

    pub fn follow(&self, kind: StreamKind, config: StreamConfig) -> StreamReader {
        self.spawn_reader(kind, None, config)
    }

    fn spawn_reader(
        &self,
        kind: StreamKind,
        session_id: Option<String>,
        config: StreamConfig,
    ) -> StreamReader {
        let (tx, rx) = mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let socket = Arc::new(Mutex::new(None));
        let worker = Worker {
            settings: self.settings().clone(),
            kind,
            config,
            tx,
            stop: stop.clone(),
            socket: socket.clone(),
            shown: VecDeque::new(),
            session_id,
            last_seq: None,
            ended: false,
        };
        let handle = thread::spawn(move || worker.run());
        StreamReader {
            rx,
            stop,
            socket,
            handle: Some(handle),
        }
    }
}

struct Worker {
    settings: ConnectionSettings,
    kind: StreamKind,
    config: StreamConfig,
    tx: Sender<StreamMessage>,
    stop: Arc<AtomicBool>,
    socket: Arc<Mutex<Option<TcpStream>>>,
    /// Log lines already sent, oldest first.
    shown: VecDeque<String>,
    /// Session streams: the session to follow, the last event received and
    /// whether its end was seen.
    session_id: Option<String>,
    last_seq: Option<u64>,
    ended: bool,
}

/// Why one connection ended.
enum End {
    Stopped,
    /// The owner dropped the receiver.
    Gone,
    Error(ClientError),
}

impl Worker {
    fn run(mut self) {
        let mut delay = self.config.initial_delay;
        loop {
            if self.stopped() {
                return;
            }
            let mut connected = false;
            let end = self.session(&mut connected);
            let error = match end {
                End::Stopped | End::Gone => return,
                End::Error(e) => e,
            };
            if connected {
                delay = self.config.initial_delay;
            }
            if self.stopped() {
                return;
            }
            let fatal = matches!(error, ClientError::Unauthorized);
            let msg = StreamMessage::Disconnected {
                error,
                retry_in: delay,
            };
            if self.tx.send(msg).is_err() || fatal {
                return;
            }
            if self.sleep(delay) {
                return;
            }
            delay = (delay * 2).min(self.config.max_delay);
        }
    }

    fn path(&self) -> String {
        match self.kind {
            StreamKind::Log => "/v1/log/stream".to_string(),
            StreamKind::Events => "/v1/events".to_string(),
            StreamKind::Session => format!(
                "/v1/sessions/{}/events",
                crate::client::encode_segment(self.session_id.as_deref().unwrap_or(""))
            ),
        }
    }

    fn stopped(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }

    /// Sleeps in short slices; true when stop was requested meanwhile.
    fn sleep(&self, total: Duration) -> bool {
        let end = Instant::now() + total;
        while Instant::now() < end {
            if self.stopped() {
                return true;
            }
            thread::sleep(Duration::from_millis(10).min(end - Instant::now()));
        }
        self.stopped()
    }

    fn unreachable(&self, reason: impl ToString) -> ClientError {
        ClientError::Unreachable {
            address: self.settings.address(),
            reason: self.scrub(&reason.to_string()),
        }
    }

    fn scrub(&self, text: &str) -> String {
        if self.settings.token.is_empty() {
            text.to_string()
        } else {
            text.replace(&self.settings.token, "<hidden>")
        }
    }

    /// One connection, from connect to end.
    fn session(&mut self, connected: &mut bool) -> End {
        let stream = match self.connect() {
            Ok(s) => s,
            Err(e) => return End::Error(e),
        };
        // Publish a clone so stop() can close the socket under a blocked read.
        match stream.try_clone() {
            Ok(c) => *self.socket.lock().unwrap() = Some(c),
            Err(e) => return End::Error(self.unreachable(e)),
        }
        // Stop may have come between the check and the publish.
        if self.stopped() {
            return End::Stopped;
        }
        let result = self.read_stream(stream, connected);
        *self.socket.lock().unwrap() = None;
        match result {
            Ok(end) => end,
            Err(e) if self.stopped() => {
                let _ = e;
                End::Stopped
            }
            Err(e) => End::Error(e),
        }
    }

    fn connect(&self) -> Result<TcpStream, ClientError> {
        let addr = self
            .settings
            .address()
            .to_socket_addrs()
            .map_err(|e| self.unreachable(e))?
            .next()
            .ok_or_else(|| self.unreachable("no address"))?;
        let stream = TcpStream::connect_timeout(&addr, self.config.connect_timeout)
            .map_err(|e| self.unreachable(e))?;
        stream
            .set_read_timeout(Some(self.config.idle_timeout))
            .map_err(|e| self.unreachable(e))?;
        let _ = stream.set_nodelay(true);
        let mut w = &stream;
        let resume = match self.last_seq {
            Some(n) => format!("Last-Event-ID: {n}\r\n"),
            None => String::new(),
        };
        write!(
            w,
            "GET {} HTTP/1.1\r\nHost: {}\r\nAuthorization: Bearer {}\r\nAccept: text/event-stream\r\nCache-Control: no-cache\r\n{}Connection: close\r\n\r\n",
            self.path(),
            self.settings.address(),
            self.settings.token,
            resume
        )
        .map_err(|e| self.unreachable(e))?;
        Ok(stream)
    }

    fn read_stream(&mut self, stream: TcpStream, connected: &mut bool) -> Result<End, ClientError> {
        let mut reader = BufReader::new(stream);
        let head = read_head(&mut reader).map_err(|e| self.io_error(e))?;
        if head.status != 200 {
            return Err(match head.status {
                401 => ClientError::Unauthorized,
                404 => ClientError::NotFound(self.path()),
                status => ClientError::Server {
                    status,
                    message: String::new(),
                },
            });
        }
        *connected = true;
        if self.tx.send(StreamMessage::Connected).is_err() {
            return Ok(End::Gone);
        }
        let body: Box<dyn Read> = if head.chunked {
            Box::new(ChunkedReader::new(reader))
        } else {
            Box::new(reader)
        };
        let mut lines = BufReader::new(body);
        let mut sse = SseParser::default();
        let mut resync = Resync::new(&self.shown);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match lines.read_until(b'\n', &mut buf) {
                Ok(0) => return Err(self.unreachable("the server closed the connection")),
                Ok(_) => {}
                Err(e) => return Err(self.io_error(e)),
            }
            let line = String::from_utf8_lossy(&buf);
            let Some((event, data)) = sse.feed(line.trim_end_matches(['\n', '\r'])) else {
                continue;
            };
            let messages = match self.decode(&event, &data, &mut resync) {
                Some(m) => m,
                None => continue,
            };
            for m in messages {
                if self.tx.send(m).is_err() {
                    return Ok(End::Gone);
                }
            }
            if self.ended {
                return Ok(End::Gone);
            }
        }
    }

    fn io_error(&self, e: io::Error) -> ClientError {
        match e.kind() {
            io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut => {
                self.unreachable("the server sent nothing for too long")
            }
            _ => self.unreachable(e),
        }
    }

    /// Turns one event into the messages to send (none when it is a repeat
    /// or unknown).
    fn decode(
        &mut self,
        event: &str,
        data: &str,
        resync: &mut Resync,
    ) -> Option<Vec<StreamMessage>> {
        match (self.kind, event) {
            (StreamKind::Log, "log") => {
                let line = serde_json::from_str::<LogLine>(data).ok()?.line;
                let fresh = resync.accept(line, &self.shown);
                for l in &fresh {
                    self.shown.push_back(l.clone());
                    if self.shown.len() > REMEMBERED_LINES {
                        self.shown.pop_front();
                    }
                }
                Some(fresh.into_iter().map(StreamMessage::Log).collect())
            }
            (StreamKind::Events, "change") => {
                let ev = serde_json::from_str::<ChangeEvent>(data).ok()?;
                Some(vec![StreamMessage::Change(ev)])
            }
            (StreamKind::Session, "session") => {
                let ev = serde_json::from_str::<SessionEvent>(data).ok()?;
                if self.last_seq.is_some_and(|n| ev.seq <= n) {
                    return None;
                }
                self.last_seq = Some(ev.seq);
                Some(vec![StreamMessage::Session(ev)])
            }
            (StreamKind::Session, "end") => {
                let info = serde_json::from_str::<SessionInfo>(data).ok()?;
                self.ended = true;
                Some(vec![StreamMessage::SessionEnded(info)])
            }
            _ => None,
        }
    }
}

/// Drops the lines the server replays on connect that were already shown.
///
/// On a new connection the server first sends its latest lines again. The
/// replay is a window of the log, so it starts at some line already shown
/// and runs up to the end of what was shown (then new lines follow). Lines
/// are held back while some alignment of the replay with the end of the
/// shown lines is still possible; when one reaches the end, the held lines
/// were repeats. When none is left, the log was rotated or lines were
/// missed, and the held lines are new.
struct Resync {
    /// Snapshot of the shown lines when the connection opened.
    base: Vec<String>,
    /// Start offsets in `base` the replay may still be aligned with.
    alive: Vec<usize>,
    pending: Vec<String>,
    done: bool,
}

impl Resync {
    fn new(shown: &VecDeque<String>) -> Self {
        let base: Vec<String> = shown.iter().cloned().collect();
        Self {
            alive: (0..base.len()).collect(),
            done: base.is_empty(),
            base,
            pending: Vec::new(),
        }
    }

    fn accept(&mut self, line: String, _shown: &VecDeque<String>) -> Vec<String> {
        if self.done {
            return vec![line];
        }
        let i = self.pending.len();
        self.pending.push(line);
        let n = self.base.len();
        let line = &self.pending[i];
        self.alive
            .retain(|&s| s + i < n && self.base[s + i] == *line);
        if self.alive.is_empty() {
            self.done = true;
            return std::mem::take(&mut self.pending);
        }
        if self.alive.iter().any(|&s| s + i == n - 1) {
            // The replay reached the end of what was shown: all repeats.
            self.done = true;
            self.pending.clear();
        }
        Vec::new()
    }
}

/// Parses server-sent event lines into `(event name, data)` pairs.
#[derive(Default)]
struct SseParser {
    event: String,
    data: Vec<String>,
}

impl SseParser {
    /// Feeds one line without its line ending. A blank line ends an event.
    fn feed(&mut self, line: &str) -> Option<(String, String)> {
        if line.is_empty() {
            let event = std::mem::take(&mut self.event);
            let data = std::mem::take(&mut self.data);
            if data.is_empty() {
                return None;
            }
            let event = if event.is_empty() {
                "message".to_string()
            } else {
                event
            };
            return Some((event, data.join("\n")));
        }
        if line.starts_with(':') {
            return None;
        }
        let (field, value) = match line.split_once(':') {
            Some((f, v)) => (f, v.strip_prefix(' ').unwrap_or(v)),
            None => (line, ""),
        };
        match field {
            "event" => self.event = value.to_string(),
            "data" => self.data.push(value.to_string()),
            _ => {}
        }
        None
    }
}

struct Head {
    status: u16,
    chunked: bool,
}

fn read_head<R: BufRead>(r: &mut R) -> io::Result<Head> {
    let mut line = String::new();
    r.read_line(&mut line)?;
    let status = line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "not an HTTP response"))?;
    let mut chunked = false;
    loop {
        let mut h = String::new();
        if r.read_line(&mut h)? == 0 || h.trim().is_empty() {
            break;
        }
        let h = h.to_ascii_lowercase();
        if h.starts_with("transfer-encoding:") && h.contains("chunked") {
            chunked = true;
        }
    }
    Ok(Head { status, chunked })
}

/// Decodes an HTTP/1.1 chunked body.
struct ChunkedReader<R: BufRead> {
    inner: R,
    left: usize,
    finished: bool,
}

impl<R: BufRead> ChunkedReader<R> {
    fn new(inner: R) -> Self {
        Self {
            inner,
            left: 0,
            finished: false,
        }
    }
}

impl<R: BufRead> Read for ChunkedReader<R> {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if self.finished || out.is_empty() {
            return Ok(0);
        }
        if self.left == 0 {
            let mut size = String::new();
            if self.inner.read_line(&mut size)? == 0 {
                return Ok(0);
            }
            let hex = size.trim().split(';').next().unwrap_or("");
            let n = usize::from_str_radix(hex, 16)
                .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "bad chunk size"))?;
            if n == 0 {
                self.finished = true;
                return Ok(0);
            }
            self.left = n;
        }
        let want = out.len().min(self.left);
        let got = self.inner.read(&mut out[..want])?;
        if got == 0 {
            return Ok(0);
        }
        self.left -= got;
        if self.left == 0 {
            let mut crlf = String::new();
            self.inner.read_line(&mut crlf)?;
        }
        Ok(got)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed_all(p: &mut SseParser, lines: &[&str]) -> Vec<(String, String)> {
        lines.iter().filter_map(|l| p.feed(l)).collect()
    }

    #[test]
    fn parses_events_comments_and_multiline_data() {
        let mut p = SseParser::default();
        let got = feed_all(
            &mut p,
            &[
                ": keep-alive",
                "",
                "event: log",
                "data: a",
                "data:b",
                "",
                "data: x",
                "",
            ],
        );
        assert_eq!(
            got,
            [
                ("log".to_string(), "a\nb".to_string()),
                ("message".to_string(), "x".to_string())
            ]
        );
    }

    #[test]
    fn resync_drops_replayed_lines_only() {
        let shown: VecDeque<String> = ["a", "b", "c"].map(String::from).into();
        let mut r = Resync::new(&shown);
        let mut out = Vec::new();
        for l in ["b", "c", "d", "e"] {
            out.extend(r.accept(l.to_string(), &shown));
        }
        assert_eq!(out, ["d", "e"]);
    }

    #[test]
    fn resync_keeps_lines_of_a_rotated_log() {
        let shown: VecDeque<String> = ["a", "b"].map(String::from).into();
        let mut r = Resync::new(&shown);
        let mut out = Vec::new();
        for l in ["x", "y"] {
            out.extend(r.accept(l.to_string(), &shown));
        }
        assert_eq!(out, ["x", "y"]);
    }

    #[test]
    fn chunked_body_is_decoded() {
        let raw = b"3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n";
        let mut r = ChunkedReader::new(&raw[..]);
        let mut s = String::new();
        r.read_to_string(&mut s).unwrap();
        assert_eq!(s, "abcde");
    }
}
