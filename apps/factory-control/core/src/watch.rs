//! Watches the factory folder so the pages refresh when task files or
//! `.dispatcher/` files change, without polling a server.
//!
//! Raw file system events are debounced (300 ms by default) and sorted into
//! three kinds. When watching cannot start, a 2 s poll of file times and
//! sizes takes over and gives the same events.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};

/// What changed in the folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum WatchEvent {
    /// A task, project or idea file was edited, created or deleted.
    TasksChanged,
    /// A dispatcher state file (heartbeat, queues, graph, events) changed.
    StateChanged,
    /// The dispatcher log changed.
    LogAppended,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WatchMode {
    /// File system notifications.
    Native,
    /// Fallback: the folder is polled.
    Polling,
}

#[derive(Debug, Clone)]
pub struct WatchConfig {
    /// Quiet time after the last raw event before an event is sent.
    pub debounce: Duration,
    /// A burst that never goes quiet is still reported after this long.
    pub max_wait: Duration,
    /// Poll period when watching fails.
    pub poll_interval: Duration,
}

impl Default for WatchConfig {
    fn default() -> Self {
        WatchConfig {
            debounce: Duration::from_millis(300),
            max_wait: Duration::from_millis(1500),
            poll_interval: Duration::from_secs(2),
        }
    }
}

const STATE_FILES: [&str; 5] = [
    "heartbeat",
    "eligible.json",
    "merge-queue.json",
    "graph.json",
    "events.jsonl",
];
const WATCHED_DIRS: [&str; 4] = ["projects", "tasks", "ideas", ".dispatcher"];

/// Sorts a path under `root` into the event it causes, or `None` when the
/// path is of no interest (other files, temporary files, other folders).
pub fn classify(root: &Path, path: &Path) -> Option<WatchEvent> {
    let rel = path.strip_prefix(root).ok()?;
    let parts: Vec<&str> = rel.iter().filter_map(|p| p.to_str()).collect();
    match parts.as_slice() {
        [".dispatcher", "dispatcher.log"] => Some(WatchEvent::LogAppended),
        [".dispatcher", name] if STATE_FILES.contains(name) => Some(WatchEvent::StateChanged),
        ["projects" | "tasks" | "ideas", .., last] if last.ends_with(".md") => {
            Some(WatchEvent::TasksChanged)
        }
        _ => None,
    }
}

/// A running watcher. Dropping it stops the background thread.
pub struct FolderWatcher {
    mode: WatchMode,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl FolderWatcher {
    /// Starts watching `root`. Never fails: when notifications are not
    /// available, the folder is polled instead (see `mode`).
    pub fn start(root: &Path, config: WatchConfig) -> (FolderWatcher, Receiver<WatchEvent>) {
        let root = root.to_path_buf();
        let (out_tx, out_rx) = mpsc::channel();
        let (raw_tx, raw_rx) = mpsc::channel::<PathBuf>();
        let stop = Arc::new(AtomicBool::new(false));

        let watcher = start_native(&root, raw_tx);
        let mode = if watcher.is_some() {
            WatchMode::Native
        } else {
            WatchMode::Polling
        };
        let thread_stop = stop.clone();
        let thread = thread::spawn(move || match watcher {
            Some((w, dirs)) => run_native(&root, w, dirs, raw_rx, out_tx, &config, &thread_stop),
            None => run_polling(&root, out_tx, &config, &thread_stop),
        });
        (
            FolderWatcher {
                mode,
                stop,
                thread: Some(thread),
            },
            out_rx,
        )
    }

    pub fn mode(&self) -> WatchMode {
        self.mode
    }
}

impl Drop for FolderWatcher {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

/// Creates the notify watcher on the folder's task and state directories.
/// `None` when it cannot be created or watches nothing.
fn start_native(
    root: &Path,
    raw_tx: Sender<PathBuf>,
) -> Option<(RecommendedWatcher, HashSet<&'static str>)> {
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(ev) = res {
            for p in ev.paths {
                let _ = raw_tx.send(p);
            }
        }
    })
    .ok()?;
    // The root itself (not recursive) shows directories created later.
    watcher.watch(root, RecursiveMode::NonRecursive).ok()?;
    let mut watched = HashSet::new();
    for d in WATCHED_DIRS {
        let p = root.join(d);
        if p.is_dir() {
            watcher.watch(&p, RecursiveMode::Recursive).ok()?;
            watched.insert(d);
        }
    }
    Some((watcher, watched))
}

fn run_native(
    root: &Path,
    mut watcher: RecommendedWatcher,
    mut watched: HashSet<&'static str>,
    raw_rx: Receiver<PathBuf>,
    out: Sender<WatchEvent>,
    config: &WatchConfig,
    stop: &AtomicBool,
) {
    let tick = Duration::from_millis(20).min(config.debounce);
    let mut pending: HashSet<WatchEvent> = HashSet::new();
    let mut first: Option<Instant> = None;
    let mut last = Instant::now();
    while !stop.load(Ordering::Relaxed) {
        match raw_rx.recv_timeout(tick) {
            Ok(path) => {
                // A watched directory that appears later starts being watched.
                for d in WATCHED_DIRS {
                    let p = root.join(d);
                    if !watched.contains(d) && p.is_dir() {
                        if watcher.watch(&p, RecursiveMode::Recursive).is_ok() {
                            watched.insert(d);
                        }
                        if let Some(ev) = scan_event(root, &p) {
                            pending.extend(ev);
                        }
                    }
                }
                if let Some(ev) = classify(root, &path) {
                    pending.insert(ev);
                } else {
                    continue;
                }
                let now = Instant::now();
                first.get_or_insert(now);
                last = now;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
        if let Some(f) = first {
            let now = Instant::now();
            if now.duration_since(last) >= config.debounce
                || now.duration_since(f) >= config.max_wait
            {
                let mut events: Vec<WatchEvent> = pending.drain().collect();
                events.sort();
                first = None;
                for e in events {
                    if out.send(e).is_err() {
                        return;
                    }
                }
            }
        }
    }
}

/// Events for files already inside a directory that began to exist.
fn scan_event(root: &Path, dir: &Path) -> Option<HashSet<WatchEvent>> {
    let mut found = HashSet::new();
    for (p, _) in snapshot_dir(dir) {
        if let Some(ev) = classify(root, &p) {
            found.insert(ev);
        }
    }
    Some(found)
}

type Snapshot = HashMap<PathBuf, (Option<SystemTime>, u64)>;

fn snapshot_dir(dir: &Path) -> Snapshot {
    let mut out = Snapshot::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for entry in rd.flatten() {
            let p = entry.path();
            let Ok(meta) = entry.metadata() else { continue };
            if meta.is_dir() {
                stack.push(p);
            } else {
                out.insert(p, (meta.modified().ok(), meta.len()));
            }
        }
    }
    out
}

fn snapshot(root: &Path) -> Snapshot {
    let mut all = Snapshot::new();
    for d in WATCHED_DIRS {
        all.extend(snapshot_dir(&root.join(d)));
    }
    all
}

/// The events that the difference between two snapshots amounts to.
fn diff(root: &Path, old: &Snapshot, new: &Snapshot) -> Vec<WatchEvent> {
    let mut found = HashSet::new();
    for (p, v) in new {
        if old.get(p) != Some(v) {
            found.extend(classify(root, p));
        }
    }
    for p in old.keys() {
        if !new.contains_key(p) {
            found.extend(classify(root, p));
        }
    }
    let mut events: Vec<_> = found.into_iter().collect();
    events.sort();
    events
}

fn run_polling(root: &Path, out: Sender<WatchEvent>, config: &WatchConfig, stop: &AtomicBool) {
    let mut old = snapshot(root);
    let mut next = Instant::now() + config.poll_interval;
    while !stop.load(Ordering::Relaxed) {
        thread::sleep(Duration::from_millis(20));
        if Instant::now() < next {
            continue;
        }
        next = Instant::now() + config.poll_interval;
        let new = snapshot(root);
        for e in diff(root, &old, &new) {
            if out.send(e).is_err() {
                return;
            }
        }
        old = new;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WAIT: Duration = Duration::from_secs(5);

    fn config() -> WatchConfig {
        WatchConfig {
            debounce: Duration::from_millis(100),
            max_wait: Duration::from_millis(1500),
            poll_interval: Duration::from_millis(200),
        }
    }

    fn temp_root(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fc-watch-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("projects/demo/tasks")).unwrap();
        fs::create_dir_all(d.join(".dispatcher")).unwrap();
        d
    }

    /// Collects everything that arrives until `quiet` passes with nothing new.
    fn drain(rx: &Receiver<WatchEvent>, first_wait: Duration, quiet: Duration) -> Vec<WatchEvent> {
        let mut got = Vec::new();
        let mut wait = first_wait;
        while let Ok(e) = rx.recv_timeout(wait) {
            got.push(e);
            wait = quiet;
        }
        got
    }

    fn one_event_each(root: &Path, rx: &Receiver<WatchEvent>) {
        let file = root.join("projects/demo/tasks/T1.md");
        let quiet = Duration::from_millis(500);
        fs::write(&file, "# one\n").unwrap();
        assert_eq!(drain(rx, WAIT, quiet), vec![WatchEvent::TasksChanged]);
        fs::write(&file, "# two\n").unwrap();
        assert_eq!(drain(rx, WAIT, quiet), vec![WatchEvent::TasksChanged]);
        fs::remove_file(&file).unwrap();
        assert_eq!(drain(rx, WAIT, quiet), vec![WatchEvent::TasksChanged]);
    }

    #[test]
    fn classify_sorts_paths() {
        let r = Path::new("/f");
        let c = |p: &str| classify(r, &r.join(p));
        assert_eq!(c("projects/a/tasks/T1.md"), Some(WatchEvent::TasksChanged));
        assert_eq!(c("projects/a/project.md"), Some(WatchEvent::TasksChanged));
        assert_eq!(c("tasks/T1.md"), Some(WatchEvent::TasksChanged));
        assert_eq!(c("ideas/I00001-a.md"), Some(WatchEvent::TasksChanged));
        assert_eq!(c(".dispatcher/heartbeat"), Some(WatchEvent::StateChanged));
        assert_eq!(c(".dispatcher/graph.json"), Some(WatchEvent::StateChanged));
        assert_eq!(
            c(".dispatcher/dispatcher.log"),
            Some(WatchEvent::LogAppended)
        );
        assert_eq!(c(".dispatcher/logs/x.log"), None);
        assert_eq!(c("projects/a/tasks/T1.md.tmp"), None);
        assert_eq!(c("config.yml"), None);
        assert_eq!(classify(r, Path::new("/other/tasks/T1.md")), None);
    }

    #[test]
    fn edit_create_delete_give_one_event_each() {
        let root = temp_root("each");
        let (w, rx) = FolderWatcher::start(&root, config());
        assert_eq!(w.mode(), WatchMode::Native);
        one_event_each(&root, &rx);
        drop(w);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_burst_of_writes_is_one_event() {
        let root = temp_root("burst");
        // A wider quiet window than the other tests: on a slow runner a pause
        // between two writes can pass 100 ms and split the burst in two.
        let cfg = WatchConfig {
            debounce: Duration::from_millis(600),
            max_wait: Duration::from_millis(5000),
            ..config()
        };
        let (_w, rx) = FolderWatcher::start(&root, cfg);
        for i in 0..20 {
            fs::write(root.join("projects/demo/tasks/T1.md"), format!("# {i}\n")).unwrap();
            thread::sleep(Duration::from_millis(5));
        }
        let got = drain(&rx, WAIT, Duration::from_millis(500));
        assert_eq!(got, vec![WatchEvent::TasksChanged]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn state_and_log_files_give_their_own_events() {
        let root = temp_root("kinds");
        let (_w, rx) = FolderWatcher::start(&root, config());
        fs::write(root.join(".dispatcher/heartbeat"), "1\n").unwrap();
        fs::write(root.join(".dispatcher/dispatcher.log"), "line\n").unwrap();
        fs::write(root.join(".dispatcher/ignored.txt"), "x").unwrap();
        let got = drain(&rx, WAIT, Duration::from_millis(500));
        assert_eq!(got, vec![WatchEvent::StateChanged, WatchEvent::LogAppended]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_directory_created_later_is_watched() {
        let root = temp_root("late");
        fs::remove_dir_all(root.join(".dispatcher")).unwrap();
        let (_w, rx) = FolderWatcher::start(&root, config());
        fs::create_dir_all(root.join(".dispatcher")).unwrap();
        thread::sleep(Duration::from_millis(300));
        fs::write(root.join(".dispatcher/dispatcher.log"), "x\n").unwrap();
        let got = drain(&rx, WAIT, Duration::from_millis(500));
        assert_eq!(got, vec![WatchEvent::LogAppended]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn polling_fallback_gives_the_same_events() {
        let root = temp_root("poll");
        let (tx, rx) = mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let t = {
            let (root, stop) = (root.clone(), stop.clone());
            thread::spawn(move || run_polling(&root, tx, &config(), &stop))
        };
        // Mtime granularity: the size change makes each step visible.
        thread::sleep(Duration::from_millis(100));
        let file = root.join("projects/demo/tasks/T1.md");
        let quiet = Duration::from_millis(600);
        fs::write(&file, "# one\n").unwrap();
        assert_eq!(drain(&rx, WAIT, quiet), vec![WatchEvent::TasksChanged]);
        fs::write(&file, "# one more\n").unwrap();
        assert_eq!(drain(&rx, WAIT, quiet), vec![WatchEvent::TasksChanged]);
        fs::remove_file(&file).unwrap();
        assert_eq!(drain(&rx, WAIT, quiet), vec![WatchEvent::TasksChanged]);
        stop.store(true, Ordering::Relaxed);
        t.join().unwrap();
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn diff_reports_changed_new_and_removed_files() {
        let root = temp_root("diff");
        let f = root.join(".dispatcher/heartbeat");
        fs::write(&f, "1").unwrap();
        let a = snapshot(&root);
        fs::write(&f, "12").unwrap();
        let b = snapshot(&root);
        assert_eq!(diff(&root, &a, &b), vec![WatchEvent::StateChanged]);
        fs::remove_file(&f).unwrap();
        let c = snapshot(&root);
        assert_eq!(diff(&root, &b, &c), vec![WatchEvent::StateChanged]);
        assert!(diff(&root, &c, &c).is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
