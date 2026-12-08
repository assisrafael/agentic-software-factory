//! State of the live dispatcher log page: a bounded list of lines, follow
//! mode, pause and text search. No UI dependencies.

use std::collections::VecDeque;

/// Lines kept; older ones are dropped so a long log stays responsive.
pub const MAX_LINES: usize = 5000;

/// The lines of `now` (the tail of the log file) that come after the last
/// line already shown. A tail that does not contain that line (the log was
/// rotated or cut) is new as a whole.
pub fn new_lines<'a>(seen: &[String], now: &'a [String]) -> &'a [String] {
    match seen.last().and_then(|l| now.iter().rposition(|n| n == l)) {
        Some(p) => &now[p + 1..],
        None => now,
    }
}

/// Severity of a log line, derived from its text (the log has no level field).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogLevel {
    Info,
    Warning,
    Error,
    /// A line that does not follow the `[time] message` shape.
    Other,
}

/// A log line split into time, level and message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LogLine<'a> {
    pub time: &'a str,
    pub level: LogLevel,
    pub message: &'a str,
}

/// Splits `[<time>] message`. The level is an explicit leading `INFO`,
/// `WARN`, `WARNING` or `ERROR` token when there is one, otherwise it is
/// guessed from words in the message; plain lines are info.
pub fn parse_line(line: &str) -> LogLine<'_> {
    let Some((time, rest)) = line.strip_prefix('[').and_then(|r| r.split_once(']')) else {
        return LogLine {
            time: "",
            level: LogLevel::Other,
            message: line,
        };
    };
    let message = rest.strip_prefix(' ').unwrap_or(rest);
    let first = message
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    let lower = message.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| lower.contains(w));
    let level = match first.as_str() {
        "error" | "err" | "fatal" => LogLevel::Error,
        "warn" | "warning" => LogLevel::Warning,
        "info" => LogLevel::Info,
        _ if has(&["error", "failed", "failure", "crash", "blocked"]) => LogLevel::Error,
        _ if has(&["warn", "retry", "stale", "timed out", "timeout"]) => LogLevel::Warning,
        _ => LogLevel::Info,
    };
    LogLine {
        time,
        level,
        message,
    }
}

#[derive(Debug, Clone)]
pub struct LogView {
    loaded: bool,
    lines: VecDeque<String>,
    cap: usize,
    /// Lines that arrived while paused and are not shown yet.
    held: usize,
    paused: bool,
    follow: bool,
}

impl Default for LogView {
    fn default() -> Self {
        Self::with_capacity(MAX_LINES)
    }
}

impl LogView {
    pub fn with_capacity(cap: usize) -> Self {
        Self {
            loaded: false,
            lines: VecDeque::new(),
            cap: cap.max(1),
            held: 0,
            paused: false,
            follow: true,
        }
    }

    pub fn push(&mut self, line: String) {
        self.lines.push_back(line);
        if self.paused {
            self.held += 1;
        }
        while self.lines.len() > self.cap {
            self.lines.pop_front();
            self.held = self.held.min(self.lines.len());
        }
    }

    /// Total lines kept, shown or held.
    pub fn len(&self) -> usize {
        self.lines.len()
    }

    pub fn is_empty(&self) -> bool {
        self.lines.is_empty()
    }

    /// The lines to show that contain `text` (case-insensitive; empty = all).
    /// While paused the lines that came in after the pause are left out.
    pub fn visible(&self, text: &str) -> Vec<&str> {
        let shown = self.lines.len() - self.held;
        let needle = text.trim().to_lowercase();
        self.lines
            .iter()
            .take(shown)
            .map(String::as_str)
            .filter(|l| needle.is_empty() || l.to_lowercase().contains(&needle))
            .collect()
    }

    pub fn is_paused(&self) -> bool {
        self.paused
    }

    /// Lines waiting while paused.
    pub fn held(&self) -> usize {
        self.held
    }

    pub fn toggle_pause(&mut self) {
        self.paused = !self.paused;
        if !self.paused {
            self.held = 0;
        }
    }

    /// Whether the log file has been read at least once.
    pub fn is_loaded(&self) -> bool {
        self.loaded
    }

    pub fn mark_loaded(&mut self) {
        self.loaded = true;
    }

    /// The Follow switch of the page header.
    pub fn follow_on(&self) -> bool {
        self.follow
    }

    pub fn toggle_follow(&mut self) {
        self.follow = !self.follow;
    }

    /// Whether the list should jump to the newest line.
    pub fn follows(&self) -> bool {
        self.follow && !self.paused
    }

    /// The person scrolled: at the bottom follow resumes, above it stops.
    pub fn set_at_bottom(&mut self, at_bottom: bool) {
        self.follow = at_bottom;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_lines_are_those_after_the_last_seen() {
        let v = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(new_lines(&[], &v(&["a", "b"])), &v(&["a", "b"])[..]);
        assert_eq!(
            new_lines(&v(&["a", "b"]), &v(&["a", "b", "c"])),
            &v(&["c"])[..]
        );
        assert!(new_lines(&v(&["a", "b"]), &v(&["a", "b"])).is_empty());
        assert_eq!(new_lines(&v(&["x"]), &v(&["a", "b"])), &v(&["a", "b"])[..]);
    }

    fn lines(v: &LogView) -> Vec<&str> {
        v.visible("")
    }

    #[test]
    fn keeps_only_the_newest_lines() {
        let mut v = LogView::with_capacity(3);
        for i in 0..10 {
            v.push(format!("l{i}"));
        }
        assert_eq!(lines(&v), ["l7", "l8", "l9"]);
        assert_eq!(v.len(), 3);
    }

    #[test]
    fn search_ignores_case() {
        let mut v = LogView::default();
        v.push("Started APP-1".into());
        v.push("idle".into());
        assert_eq!(v.visible("app-1"), ["Started APP-1"]);
        assert_eq!(v.visible("  "), ["Started APP-1", "idle"]);
    }

    #[test]
    fn pause_holds_new_lines_until_resumed() {
        let mut v = LogView::default();
        v.push("a".into());
        v.toggle_pause();
        v.push("b".into());
        assert_eq!(lines(&v), ["a"]);
        assert_eq!(v.held(), 1);
        assert!(!v.follows());
        v.toggle_pause();
        assert_eq!(lines(&v), ["a", "b"]);
    }

    #[test]
    fn held_never_exceeds_the_buffer() {
        let mut v = LogView::with_capacity(2);
        v.toggle_pause();
        for i in 0..5 {
            v.push(i.to_string());
        }
        assert!(lines(&v).is_empty());
        assert_eq!(v.held(), 2);
    }

    #[test]
    fn scrolling_up_stops_follow_and_bottom_resumes_it() {
        let mut v = LogView::default();
        assert!(v.follows());
        v.set_at_bottom(false);
        assert!(!v.follows());
        v.set_at_bottom(true);
        assert!(v.follows());
    }

    #[test]
    fn parses_time_level_and_message() {
        let l = parse_line("[2026-12-08 17:35] T1: build failed");
        assert_eq!(l.time, "2026-12-08 17:35");
        assert_eq!(l.level, LogLevel::Error);
        assert_eq!(l.message, "T1: build failed");
        assert_eq!(parse_line("[12:00] WARN low disk").level, LogLevel::Warning);
        assert_eq!(parse_line("[12:00] retrying push").level, LogLevel::Warning);
        assert_eq!(parse_line("[12:00] started").level, LogLevel::Info);
        let o = parse_line("plain text");
        assert_eq!((o.time, o.level), ("", LogLevel::Other));
    }

    #[test]
    fn follow_toggles() {
        let mut v = LogView::default();
        assert!(v.follow_on());
        v.toggle_follow();
        assert!(!v.follows());
        assert!(!v.is_loaded());
        v.mark_loaded();
        assert!(v.is_loaded());
    }
}
