// The dispatcher restarts itself onto new engine code: after a plugin version change or a
// changed dist/, it stops starting agents, waits until none runs, rebuilds when the sources
// are newer than dist/ (and the build tooling is there), then re-executes itself.
// Every effect is injected (see Deps), so tests can drive it without a real restart.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { runAsync } from './lib.ts';

export interface Snapshot {
  version: string;
  hash: string; // content hash of dist/*.mjs
  recordFormat: number; // agent record format the plugin declares (plugin.json `recordFormat`, default 1)
}

// The format of the agent records in .dispatcher/<kind>/<task>.json, stamped on every record (`format`).
// Bump it, and `recordFormat` in .claude-plugin/plugin.json with it, only for a change a running dispatcher
// cannot read: a self-update across a bump drains running agents first; any other update restarts at once.
export const RECORD_FORMAT = 1;

export interface Deps {
  read(): Snapshot;
  srcNewer(): boolean; // sources in src/ are newer than dist/
  srcStamp(): number; // newest mtime in src/; changes when the sources change
  canBuild(): boolean;
  build(): void; // throws on failure
  buildAsync?(): Promise<void>; // non-blocking twin of build (rejects on failure)
  liveAgents(): number;
  restart(): void; // re-execute detached and exit
  restartPending(): boolean; // a previous restart is not confirmed yet (restart.json present)
  markRestart(info: { from: Snapshot; to: Snapshot }): void; // record it before re-executing
  log(s: string): void;
}

export interface Updater {
  // Call once per pass, before it. `hold` true = start no new agents this pass.
  step(): { hold: boolean };
  // Non-blocking twin of step: the build does not freeze the event loop (falls back to build() without buildAsync).
  stepAsync(): Promise<{ hold: boolean }>;
}

export function createUpdater(deps: Deps): Updater {
  const start = deps.read();
  let restarted = false;
  let waitLogged = false;
  let pendingLogged = false;
  let failedStamp: number | null = null; // source stamp at the last failed or impossible build
  type Hold = { hold: boolean };
  type Pending = { stamp: number; live: number; now: Snapshot };
  // Everything before the build: either the answer, or the build is due.
  const before = (): Hold | Pending => {
    if (restarted) return { hold: true };
    let now: Snapshot;
    try {
      now = deps.read();
    } catch (e) {
      deps.log(`self-update: cannot read the plugin version or dist/ (${(e as Error).message}); staying on this code`);
      return { hold: false };
    }
    if (now.version === start.version && now.hash === start.hash) return { hold: false };
    if (deps.restartPending()) {
      if (!pendingLogged)
        deps.log('self-update: the last restart is not confirmed yet (restart.json); not restarting again');
      pendingLogged = true;
      return { hold: false };
    }
    const live = deps.liveAgents();
    if (live > 0 && now.recordFormat !== start.recordFormat) {
      if (!waitLogged)
        deps.log(
          `self-update: plugin ${start.version} -> ${now.version}${now.hash === start.hash ? '' : ' (dist/ changed)'}; agent record format ${start.recordFormat} -> ${now.recordFormat}; no new agents, waiting for ${live} running agent(s)`,
        );
      waitLogged = true;
      return { hold: true };
    }
    if (deps.srcNewer()) {
      const stamp = deps.srcStamp();
      // a build failed earlier: try again only when the sources changed since
      if (failedStamp !== null && stamp === failedStamp) return { hold: false };
      if (!deps.canBuild()) {
        deps.log('self-update: sources are newer than dist/ but the build tooling is missing; staying on the old code');
        failedStamp = stamp;
        return { hold: false };
      }
      deps.log('self-update: sources are newer than dist/, running pnpm build');
      return { stamp, live, now };
    }
    return after(live, now);
  };
  const buildFailed = (p: Pending, e: unknown): Hold => {
    deps.log(`self-update: build failed, the old dispatcher keeps running (${(e as Error).message.split('\n')[0]})`);
    failedStamp = p.stamp;
    waitLogged = false;
    return { hold: false };
  };
  const after = (live: number, now: Snapshot): Hold => {
    deps.log(`self-update: restarting onto the new code${live > 0 ? ` (${live} running agent(s) keep going)` : ''}`);
    try {
      deps.markRestart({ from: start, to: now });
    } catch (e) {
      deps.log(`self-update: cannot write restart.json: ${e instanceof Error ? e.message : e}`);
    }
    restarted = true;
    deps.restart();
    return { hold: true };
  };
  return {
    step() {
      const r = before();
      if (!('stamp' in r)) return r;
      try {
        deps.build();
      } catch (e) {
        return buildFailed(r, e);
      }
      return after(r.live, r.now);
    },
    async stepAsync() {
      const r = before();
      if (!('stamp' in r)) return r;
      try {
        if (deps.buildAsync) await deps.buildAsync();
        else deps.build();
      } catch (e) {
        return buildFailed(r, e);
      }
      return after(r.live, r.now);
    },
  };
}

// ---------------------------------------------------------------- real dependencies

const walk = (dir: string, ext: string): string[] =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((d) =>
          d.isDirectory() ? walk(path.join(dir, d.name), ext) : d.name.endsWith(ext) ? [path.join(dir, d.name)] : [],
        )
    : [];

export function readSnapshot(pluginRoot: string): Snapshot {
  const meta = JSON.parse(fs.readFileSync(path.join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  const h = crypto.createHash('sha1');
  for (const f of walk(path.join(pluginRoot, 'dist'), '.mjs').sort()) {
    h.update(path.basename(f));
    h.update(fs.readFileSync(f));
  }
  const rf = Number(meta.recordFormat);
  return {
    version: String(meta.version ?? ''),
    hash: h.digest('hex'),
    recordFormat: Number.isInteger(rf) && rf > 0 ? rf : 1,
  };
}

const newest = (files: string[]): number => files.reduce((m, f) => Math.max(m, fs.statSync(f).mtimeMs), 0);

const srcFiles = (pluginRoot: string): string[] =>
  walk(path.join(pluginRoot, 'src'), '.ts').filter((f) => !f.endsWith('.test.ts'));

export const sourcesStamp = (pluginRoot: string): number => newest(srcFiles(pluginRoot));

// Content hash of the build inputs; `pnpm build` writes it to dist/.src-hash (see build.mjs).
export function sourcesHash(pluginRoot: string): string {
  const h = crypto.createHash('sha1');
  const files = [...srcFiles(pluginRoot), path.join(pluginRoot, 'build.mjs')].filter((f) => fs.existsSync(f)).sort();
  for (const f of files) {
    h.update(path.relative(pluginRoot, f));
    h.update('\0');
    h.update(fs.readFileSync(f));
    h.update('\0');
  }
  return h.digest('hex');
}

// dist/ is stale when its recorded source hash differs from the sources' (content, not mtime: a git checkout
// touches every file). Without a stamp (a dist built by an older build.mjs) it falls back to mtimes.
export function sourcesNewer(pluginRoot: string): boolean {
  const src = srcFiles(pluginRoot);
  const dist = walk(path.join(pluginRoot, 'dist'), '.mjs');
  if (!src.length || !dist.length) return false;
  let stamp: string | null = null;
  try {
    stamp = fs.readFileSync(path.join(pluginRoot, 'dist', '.src-hash'), 'utf8').trim();
  } catch {
    /* no stamp */
  }
  if (stamp !== null) return stamp !== sourcesHash(pluginRoot);
  return newest(src) > newest(dist);
}

// ---------------------------------------------------------------- restart marker

// .dispatcher/restart.json is written just before a self-restart and removed by the new
// dispatcher after its first successful pass. Left behind, the new code never got that far.
export const RESTART_STALE_MS = 2 * 60e3;
export interface RestartMark {
  from: Snapshot;
  to: Snapshot;
  at: string; // ISO time
}

export function writeRestartMark(file: string, info: { from: Snapshot; to: Snapshot }, now = new Date()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const mark: RestartMark = { ...info, at: now.toISOString() };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(mark));
  fs.renameSync(tmp, file);
}

export function readRestartMark(file: string): RestartMark | null {
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    return m && typeof m.at === 'string' ? (m as RestartMark) : null;
  } catch {
    return fs.existsSync(file)
      ? { from: { version: '?', hash: '', recordFormat: 1 }, to: { version: '?', hash: '', recordFormat: 1 }, at: '' }
      : null;
  }
}

export const confirmRestart = (file: string): void => fs.rmSync(file, { force: true });

export function logTail(logFile: string, n = 5): string[] {
  try {
    return fs
      .readFileSync(logFile, 'utf8')
      .split('\n')
      .filter((l) => l.trim())
      .slice(-n);
  } catch {
    return [];
  }
}

// A restart that nobody confirmed: the marker is older than 2 minutes and no live dispatcher
// holds the lock. Returns the message lines to show (first line is the headline), or null.
export function restartFailure(file: string, logFile: string, live: boolean, now = Date.now()): string[] | null {
  if (live) return null;
  const m = readRestartMark(file);
  if (!m) return null;
  const at = Date.parse(m.at);
  if (Number.isFinite(at) && now - at < RESTART_STALE_MS) return null;
  const ver = m.from.version === m.to.version ? m.to.version : `${m.from.version} -> ${m.to.version}`;
  const tail = logTail(logFile).map((l) => l.replace(/[\x00-\x1f\x7f]/g, ''));
  return [
    `self-update restart failed (${ver}): no dispatcher running after the restart; fix the code, then /sf:dispatcher:start`,
    ...tail,
  ];
}

export function realDeps(opts: {
  pluginRoot: string;
  liveAgents: () => number;
  releaseLock: () => void;
  logFile: string;
  restartFile: string;
  log: (s: string) => void;
  aroundBuild?: <T>(f: () => T) => T; // keeps the dispatcher heartbeat fresh during the build
  aroundBuildAsync?: <T>(f: () => Promise<T>) => Promise<T>; // same, for the non-blocking build
}): Deps {
  const repoRoot = path.resolve(opts.pluginRoot, '..', '..');
  return {
    read: () => readSnapshot(opts.pluginRoot),
    srcNewer: () => sourcesNewer(opts.pluginRoot),
    srcStamp: () => sourcesStamp(opts.pluginRoot),
    canBuild: () =>
      fs.existsSync(path.join(opts.pluginRoot, 'build.mjs')) &&
      fs.existsSync(path.join(repoRoot, 'node_modules', '.bin', 'esbuild')),
    build: () => {
      const go = () =>
        execFileSync('pnpm', ['build'], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], timeout: 5 * 60e3 });
      if (opts.aroundBuild) opts.aroundBuild(go);
      else go();
    },
    buildAsync: async () => {
      const go = () => runAsync('pnpm', ['build'], { cwd: repoRoot, timeoutMs: 5 * 60e3, kind: 'build' });
      await (opts.aroundBuildAsync ? opts.aroundBuildAsync(go) : go());
    },
    liveAgents: opts.liveAgents,
    log: opts.log,
    restartPending: () => fs.existsSync(opts.restartFile),
    markRestart: (info) => writeRestartMark(opts.restartFile, info),
    restart: () => {
      opts.releaseLock();
      const out = fs.openSync(opts.logFile, 'a');
      const child = spawn(process.execPath, [process.argv[1]!, 'run'], {
        detached: true,
        stdio: ['ignore', out, out],
        cwd: process.cwd(),
        env: process.env,
      });
      child.unref();
      process.exit(0);
    },
  };
}
