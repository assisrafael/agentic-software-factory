// Retention of `.dispatcher/`: old logs of finished tasks are removed, a big events.jsonl is archived.
// Archives are `events-<date>.jsonl.gz` next to it; readEventLines() reads them before the live file.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { WITH_GARDENER, EVENTS, JOURNAL, LOGS, SNAPSHOTS, STATE, repoOf, worktreeOf, taskStore } from './lib.ts';
import { baseBranchSync, gitSync } from './cli-sync.ts';
import type { Config } from '@software-factory/core';

const DAY_MS = 86400e3;
const STAMP = () => path.join(STATE, 'prune.stamp');
const ARCHIVE = /^events-\d{4}-\d{2}-\d{2}(-\d+)?\.jsonl\.gz$/;

const archives = (): string[] => {
  try {
    return fs
      .readdirSync(STATE)
      .filter((f) => ARCHIVE.test(f))
      .sort();
  } catch {
    return [];
  }
};

/**
 * Pushes the non-empty lines of `buf` into `out`. A line is tested for the `skip` texts as bytes, so a skipped line is
 * never decoded into a string: that keeps a 60 MB history (98% of it skipped) from costing hundreds of MB.
 */
function pushLines(buf: Buffer, out: string[], skip: readonly string[]): void {
  const needles = skip.map((x) => Buffer.from(x));
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf(10, start);
    if (end < 0) end = buf.length;
    if (end > start) {
      const line = buf.subarray(start, end);
      if (!needles.some((n) => line.includes(n))) out.push(line.toString('utf8'));
    }
    start = end + 1;
  }
}

/** Every event line, oldest first: the archives, then events.jsonl; a line containing any `skip` text is left out (the view drops the bulky command-timing lines it never uses). An archive that cannot be read is named in `skipped`. */
export function readEventLines(skip: readonly string[] = []): { lines: string[]; skipped: string[] } {
  const lines: string[] = [];
  const skipped: string[] = [];
  for (const f of archives()) {
    try {
      const buf = zlib.gunzipSync(fs.readFileSync(path.join(STATE, f)));
      const mark = lines.length;
      try {
        pushLines(buf, lines, skip);
      } catch (e) {
        lines.length = mark;
        throw e;
      }
    } catch {
      skipped.push(f);
    }
  }
  try {
    pushLines(fs.readFileSync(EVENTS), lines, skip);
  } catch {
    /* none yet */
  }
  return { lines, skipped };
}

/** Event lines the view never reads: command timings are about 98% of the file. */
export const VIEW_SKIP = ['"type":"cmd"', '"type":"pass"'] as const;

const T_OF = /"t":(\d+)/;

/** The lines whose `t` is `sinceMs` or later, so a caller parses only the window it reports on. A line without a readable `t` (torn) is dropped. */
export function linesSince(lines: string[], sinceMs: number): string[] {
  return lines.filter((l) => Number(T_OF.exec(l)?.[1] ?? NaN) >= sinceMs);
}

const ymd = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Removes old logs of done or cancelled tasks and archives an oversized events file. `dryRun` only reports. */
export function prune(cfg: Config, { dryRun = false, now = Date.now() } = {}): string[] {
  const out: string[] = [];
  const days = Number(cfg.retention.logs_days);
  const maxMb = Number(cfg.retention.events_max_mb);
  const finished = taskStore
    .list(WITH_GARDENER)
    .filter((t) => t.fm.status === 'done' || t.fm.status === 'cancelled')
    .map((t) => t.name);
  let files: string[] = [];
  try {
    files = fs.readdirSync(LOGS);
  } catch {
    /* no logs */
  }
  if (Number.isFinite(days) && days >= 0) {
    for (const f of files) {
      if (!finished.some((n) => f.startsWith(`${n}.`))) continue;
      const p = path.join(LOGS, f);
      try {
        const st = fs.statSync(p);
        if (!st.isFile() || now - st.mtimeMs < days * DAY_MS) continue;
        if (!dryRun) fs.rmSync(p, { force: true });
        out.push(`${dryRun ? 'would remove' : 'removed'} log ${f}`);
      } catch {
        /* vanished meanwhile */
      }
    }
  }
  // size cap on the transcripts of finished tasks: the oldest go first until the total fits
  const capMb = Number((cfg.retention as { logs_max_mb?: number }).logs_max_mb ?? 500);
  if (Number.isFinite(capMb) && capMb > 0) {
    const gone = new Set(out.map((l) => l.split(' log ')[1]));
    const ts = files
      .filter((f) => f.endsWith('.jsonl') && finished.some((n) => f.startsWith(`${n}.`)) && !gone.has(f))
      .map((f) => {
        try {
          const st = fs.statSync(path.join(LOGS, f));
          return { f, size: st.size, mtime: st.mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((x): x is { f: string; size: number; mtime: number } => !!x)
      .sort((a, b) => a.mtime - b.mtime);
    let total = ts.reduce((a, x) => a + x.size, 0);
    for (const x of ts) {
      if (total <= capMb * 1048576) break;
      if (!dryRun) fs.rmSync(path.join(LOGS, x.f), { force: true });
      total -= x.size;
      out.push(`${dryRun ? 'would remove' : 'removed'} log ${x.f} (transcripts over ${capMb} MB)`);
    }
  }
  if (Number.isFinite(maxMb) && maxMb > 0) {
    let size = 0;
    try {
      size = fs.statSync(EVENTS).size;
    } catch {
      /* none */
    }
    if (size > maxMb * 1024 * 1024) {
      let name = `events-${ymd(now)}.jsonl.gz`;
      for (let n = 2; fs.existsSync(path.join(STATE, name)); n++) name = `events-${ymd(now)}-${n}.jsonl.gz`;
      out.push(`${dryRun ? 'would archive' : 'archived'} events.jsonl (${(size / 1048576).toFixed(1)} MB) to ${name}`);
      if (!dryRun) {
        // move the live file aside first: an event appended meanwhile starts a fresh events.jsonl
        const tmp = `${EVENTS}.rotating`;
        fs.renameSync(EVENTS, tmp);
        // write under a temporary name and rename, so a reader never sees a half-written archive
        const part = path.join(STATE, `${name}.part`);
        fs.writeFileSync(part, zlib.gzipSync(fs.readFileSync(tmp)));
        fs.renameSync(part, path.join(STATE, name));
        fs.rmSync(tmp, { force: true });
      }
    }
  }
  return out;
}

/** The dispatcher's daily run: prunes when the last run is a day old or older. */
export function pruneIfDue(cfg: Config, now = Date.now()): string[] {
  let last = 0;
  try {
    last = fs.statSync(STAMP()).mtimeMs;
  } catch {
    /* never ran */
  }
  if (now - last < DAY_MS) return [];
  const out = [...prune(cfg, { now }), ...gc(cfg, { now }), ...sweepTmp(cfg, { now })];
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(STAMP(), String(now));
  fs.utimesSync(STAMP(), new Date(now), new Date(now));
  return out.map((l) => `prune: ${l}`);
}

const PAST: Record<string, string> = {
  remove: 'removed',
  delete: 'deleted',
  prune: 'pruned',
  drop: 'dropped',
};

const rotateLog = (file: string, maxMb: number, dryRun: boolean, now: number, out: string[]): void => {
  let size = 0;
  try {
    size = fs.statSync(file).size;
  } catch {
    return;
  }
  if (!(maxMb > 0) || size <= maxMb * 1024 * 1024) return;
  const base = path.basename(file, '.log');
  let name = `${base}-${ymd(now)}.log.gz`;
  for (let n = 2; fs.existsSync(path.join(STATE, name)); n++) name = `${base}-${ymd(now)}-${n}.log.gz`;
  out.push(
    `${dryRun ? 'would rotate' : 'rotated'} ${path.basename(file)} (${(size / 1048576).toFixed(1)} MB) to ${name}`,
  );
  if (dryRun) return;
  // copy, then truncate: the dispatcher holds the file open for appending, so it must not be renamed
  fs.writeFileSync(path.join(STATE, name), zlib.gzipSync(fs.readFileSync(file)));
  fs.truncateSync(file, 0);
};

/**
 * Removes what finished (done or cancelled) tasks leave behind: their worktrees and merged local task branches, stale
 * worktree entries, journals, offsets, snapshots, human-check entries; rotates dispatcher.log and sidebar.log past
 * `retention.events_max_mb`. Never touches a live task, a branch with unmerged commits or an agent record.
 * `dryRun` only reports.
 */
export function gc(cfg: Config, { dryRun = false, now = Date.now() } = {}): string[] {
  const out: string[] = [];
  const say = (verb: string, what: string) => out.push(`${dryRun ? `would ${verb}` : (PAST[verb] ?? verb)} ${what}`);
  const tasks = taskStore.list(WITH_GARDENER);
  const isFinished = (s: unknown) => s === 'done' || s === 'cancelled';
  const finished = tasks.filter((t) => isFinished(t.fm.status));
  const live = new Set(tasks.filter((t) => !isFinished(t.fm.status)).map((t) => t.name));
  const gone = new Set(finished.map((t) => t.name));
  const prefix = cfg.git.branch_prefix || 'task/';

  // worktrees, stale worktree entries and merged branches, per repo
  const repos = new Map<string, string[]>();
  for (const t of finished) {
    let repo: string | undefined;
    try {
      repo = repoOf(t);
    } catch {
      /* unresolvable repo */
    }
    if (repo && fs.existsSync(repo)) repos.set(repo, [...(repos.get(repo) ?? []), t.name]);
  }
  for (const [repo, names] of repos) {
    const removedWts = new Set<string>();
    try {
      for (const t of finished.filter((x) => names.includes(x.name))) {
        const wt = worktreeOf(t, cfg);
        if (!fs.existsSync(wt)) continue;
        try {
          if (dryRun) {
            if (gitSync(wt, 'status', '--porcelain')) throw new Error('dirty');
          } else gitSync(repo, 'worktree', 'remove', wt); // refuses a dirty worktree
          removedWts.add(fs.realpathSync(wt));
          say('remove', `worktree ${wt}`);
        } catch {
          out.push(`kept worktree ${wt} (not clean)`);
        }
      }
      const stale = gitSync(repo, 'worktree', 'list', '--porcelain')
        .split('\n')
        .filter((l) => l.startsWith('prunable')).length;
      if (stale) {
        if (!dryRun) gitSync(repo, 'worktree', 'prune');
        say('prune', `${stale} stale worktree entr${stale === 1 ? 'y' : 'ies'} of ${repo}`);
      }
      const base = baseBranchSync(repo, cfg);
      // branches still checked out in a worktree that stays (a dry run has not removed the others yet)
      const checkedOut: string[] = [];
      let cur = '';
      for (const l of gitSync(repo, 'worktree', 'list', '--porcelain').split('\n')) {
        if (l.startsWith('worktree ')) cur = l.slice(9);
        else if (l.startsWith('branch ') && !(dryRun && removedWts.has(cur))) checkedOut.push(l.slice(18));
      }
      const ancestors = new Set(gitSync(repo, 'branch', '--merged', base, '--format=%(refname:short)').split('\n'));
      const branches = gitSync(repo, 'branch', '--list', `${prefix}*`, '--format=%(refname:short)')
        .split('\n')
        .filter((b) => b && b !== base);
      for (const b of branches) {
        const name = b.slice(prefix.length);
        if (live.has(name) || checkedOut.includes(b)) continue;
        // a squash or rebase merge leaves the branch off main's ancestry: a done task merged on GitHub has landed
        const t = finished.find((x) => x.name === name);
        const landed =
          ancestors.has(b) || (t?.fm.status === 'done' && String(t.fm.done_via ?? '').startsWith('merged'));
        if (!landed) continue;
        if (!dryRun) {
          try {
            gitSync(repo, 'branch', '-D', b);
          } catch {
            continue;
          }
        }
        say('delete', `merged branch ${b}`);
      }
    } catch {
      /* not a git repo, or git failed: leave it */
    }
  }

  // journals, offsets and snapshots
  const sweep = (dir: string, match: (f: string) => string | null) => {
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const f of files) {
      const n = match(f);
      if (!n || !gone.has(n) || live.has(n)) continue;
      if (!dryRun) fs.rmSync(path.join(dir, f), { force: true });
      say('remove', `${path.relative(STATE, path.join(dir, f))}`);
    }
  };
  sweep(JOURNAL, (f) => /^(.+)\.(jsonl|offset)$/.exec(f)?.[1] ?? null);
  sweep(SNAPSHOTS, (f) => /^(.+)\.md$/.exec(f)?.[1] ?? null);

  // human-check*.json: entries of finished tasks
  for (const f of ['human-checks.json', 'human-check-results.json']) {
    const file = path.join(STATE, f);
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
      const drop = Object.keys(data).filter((k) => gone.has(k));
      if (!drop.length) continue;
      for (const k of drop) delete data[k];
      if (!dryRun) fs.writeFileSync(file, JSON.stringify(data));
      say('drop', `${drop.length} finished-task entr${drop.length === 1 ? 'y' : 'ies'} from ${f}`);
    } catch {
      /* none, or not readable */
    }
  }

  const maxMb = Number(cfg.retention.events_max_mb);
  for (const f of ['dispatcher.log', 'sidebar.log']) rotateLog(path.join(STATE, f), maxMb, dryRun, now, out);
  return out;
}

const globRe = (g: string): RegExp => new RegExp(`^${g.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*')}$`);

/** Newest modification time (ms) of `p` and of everything inside it. Uses lstat: a symlink is never followed. */
function newestMtime(p: string): number {
  let st: fs.Stats;
  try {
    st = fs.lstatSync(p);
  } catch {
    return 0;
  }
  let newest = st.mtimeMs;
  if (!st.isDirectory()) return newest;
  let names: string[] = [];
  try {
    names = fs.readdirSync(p);
  } catch {
    return Number.POSITIVE_INFINITY; // unreadable: treat as busy
  }
  for (const n of names) newest = Math.max(newest, newestMtime(path.join(p, n)));
  return newest;
}

/** Paths some live process has as its cwd, root or an open file, read from /proc (a link the user cannot read is skipped). */
function heldPaths(): string[] {
  const held: string[] = [];
  let pids: string[] = [];
  try {
    pids = fs.readdirSync('/proc').filter((f) => /^\d+$/.test(f));
  } catch {
    return held;
  }
  for (const pid of pids) {
    for (const l of ['cwd', 'root']) {
      try {
        held.push(fs.readlinkSync(`/proc/${pid}/${l}`));
      } catch {
        /* gone or not ours */
      }
    }
    try {
      for (const fd of fs.readdirSync(`/proc/${pid}/fd`)) {
        try {
          held.push(fs.readlinkSync(`/proc/${pid}/fd/${fd}`));
        } catch {
          /* closed meanwhile */
        }
      }
    } catch {
      /* not ours */
    }
  }
  return held;
}

/**
 * Removes stale top-level entries of the temp dir that killed test and tool runs leave behind: owned by this user,
 * named like `retention.tmp_sweep_patterns`, nothing inside modified for `tmp_sweep_hours`, and not held open (cwd or
 * a file descriptor) by a live process. Symlinks are never followed or removed; `claude-*` is never touched.
 * Off when `retention.tmp_sweep` is false. `dryRun` only reports.
 */
export function sweepTmp(
  cfg: Config,
  { dryRun = false, now = Date.now(), dir = os.tmpdir() }: { dryRun?: boolean; now?: number; dir?: string } = {},
): string[] {
  const r = cfg.retention;
  if (!r.tmp_sweep) return [];
  const hours = Number(r.tmp_sweep_hours);
  if (!Number.isFinite(hours) || hours < 0) return [];
  const pats = r.tmp_sweep_patterns.filter((g) => !g.startsWith('claude-')).map(globRe);
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const uid = process.getuid?.();
  const cands: string[] = [];
  for (const n of names) {
    if (!pats.some((re) => re.test(n))) continue;
    const p = path.join(dir, n);
    try {
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink() || (uid !== undefined && st.uid !== uid)) continue;
      if (now - newestMtime(p) <= hours * 3600e3) continue;
      cands.push(p);
    } catch {
      /* vanished meanwhile */
    }
  }
  if (!cands.length) return [];
  const held = heldPaths();
  const removed: string[] = [];
  for (const p of cands) {
    if (held.some((h) => h === p || h.startsWith(`${p}/`))) continue;
    if (!dryRun) {
      try {
        fs.rmSync(p, { recursive: true, force: true });
      } catch {
        continue;
      }
    }
    removed.push(p);
  }
  if (!removed.length) return [];
  return [
    ...removed.map((p) => `${dryRun ? 'would remove' : 'removed'} stale temp entry ${p}`),
    `${dryRun ? 'would remove' : 'removed'} ${removed.length} stale temp entr${removed.length === 1 ? 'y' : 'ies'} from ${dir}`,
  ];
}
