//! State of the live dispatcher log page: a bounded list of lines, follow
//! mode, pause, text search and the reconnect notice. No UI dependencies.

use crate::stream::StreamMessage;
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

#[derive(Debug, Clone)]
pub struct LogView {
    lines: VecDeque<String>,
    cap: usize,
    /// Lines that arrived while paused and are not shown yet.
    held: usize,
    paused: bool,
    follow: bool,
    notice: Option<String>,
    /// True after a drop, so the next connect is reported as a reconnect.
    dropped: bool,
}

impl Default for LogView {
    fn default() -> Self {
        Self::with_capacity(MAX_LINES)
    }
}

impl LogView {
    pub fn with_capacity(cap: usize) -> Self {
        Self {
            lines: VecDeque::new(),
            cap: cap.max(1),
            held: 0,
            paused: false,
            follow: true,
            notice: None,
            dropped: false,
        }
    }

    /// Applies one message of the log stream.
    pub fn apply(&mut self, msg: StreamMessage) {
        match msg {
            StreamMessage::Log(line) => self.push(line),
            StreamMessage::Connected => {
                self.notice = self.dropped.then(|| "Reconnected.".to_string());
                self.dropped = false;
            }
            StreamMessage::Disconnected { error, retry_in } => {
                self.dropped = true;
                self.notice = Some(format!(
                    "Connection lost ({error}). Reconnecting in {} s...",
                    retry_in.as_secs().max(1)
                ));
            }
            StreamMessage::Change(_)
            | StreamMessage::Session(_)
            | StreamMessage::SessionEnded(_) => {}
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

    /// Whether the list should jump to the newest line.
    pub fn follows(&self) -> bool {
        self.follow && !self.paused
    }

    /// The person scrolled: at the bottom follow resumes, above it stops.
    pub fn set_at_bottom(&mut self, at_bottom: bool) {
        self.follow = at_bottom;
    }

    pub fn notice(&self) -> Option<&str> {
        self.notice.as_deref()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ClientError;
    use std::time::Duration;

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
    fn reconnect_notice() {
        let mut v = LogView::default();
        v.apply(StreamMessage::Connected);
        assert_eq!(v.notice(), None);
        v.apply(StreamMessage::Disconnected {
            error: ClientError::Unauthorized,
            retry_in: Duration::from_secs(2),
        });
        assert!(v.notice().unwrap().contains("Reconnecting in 2 s"));
        v.apply(StreamMessage::Connected);
        assert_eq!(v.notice(), Some("Reconnected."));
    }
}
