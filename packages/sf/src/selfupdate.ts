// The dispatcher restarts itself onto new engine code: after a plugin version change or a
// changed dist/, it stops starting agents, waits until none runs, rebuilds when the sources
// are newer than dist/ (and the build tooling is there), then re-executes itself.
// Every effect is injected (see Deps), so tests can drive it without a real restart.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';

export interface Snapshot {
  version: string;
  hash: string; // content hash of dist/*.mjs
}

export interface Deps {
  read(): Snapshot;
  srcNewer(): boolean; // sources in src/ are newer than dist/
  canBuild(): boolean;
  build(): void; // throws on failure
  liveAgents(): number;
  restart(): void; // re-execute detached and exit
  log(s: string): void;
}

export interface Updater {
  // Call once per pass, before it. `hold` true = start no new agents this pass.
  step(): { hold: boolean };
}

export function createUpdater(deps: Deps): Updater {
  const start = deps.read();
  let restarted = false;
  let waitLogged = false;
  let failedKey: string | null = null;
  return {
    step() {
      if (restarted) return { hold: true };
      let now: Snapshot;
      try {
        now = deps.read();
      } catch (e) {
        deps.log(
          `self-update: cannot read the plugin version or dist/ (${(e as Error).message}); staying on this code`,
        );
        return { hold: false };
      }
      if (now.version === start.version && now.hash === start.hash) return { hold: false };
      const key = `${now.version}:${now.hash}`;
      const live = deps.liveAgents();
      if (live > 0) {
        if (!waitLogged)
          deps.log(
            `self-update: plugin ${start.version} -> ${now.version}${now.hash === start.hash ? '' : ' (dist/ changed)'}; no new agents, waiting for ${live} running agent(s)`,
          );
        waitLogged = true;
        return { hold: true };
      }
      if (failedKey !== null) {
        // a build failed earlier: try again only when the sources changed since
        if (!deps.srcNewer()) return { hold: false };
      }
      if (deps.srcNewer()) {
        if (!deps.canBuild()) {
          if (failedKey !== key)
            deps.log(
              'self-update: sources are newer than dist/ but the build tooling is missing; staying on the old code',
            );
          failedKey = key;
          return { hold: false };
        }
        deps.log('self-update: no agent running; sources are newer than dist/, running pnpm build');
        try {
          deps.build();
        } catch (e) {
          deps.log(
            `self-update: build failed, the old dispatcher keeps running (${(e as Error).message.split('\n')[0]})`,
          );
          failedKey = key;
          waitLogged = false;
          return { hold: false };
        }
      }
      deps.log('self-update: no agent running; restarting onto the new code');
      restarted = true;
      deps.restart();
      return { hold: true };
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
  return { version: String(meta.version ?? ''), hash: h.digest('hex') };
}

const newest = (files: string[]): number => files.reduce((m, f) => Math.max(m, fs.statSync(f).mtimeMs), 0);
const oldest = (files: string[]): number => files.reduce((m, f) => Math.min(m, fs.statSync(f).mtimeMs), Infinity);

export function sourcesNewer(pluginRoot: string): boolean {
  const src = walk(path.join(pluginRoot, 'src'), '.ts').filter((f) => !f.endsWith('.test.ts'));
  const dist = walk(path.join(pluginRoot, 'dist'), '.mjs');
  if (!src.length || !dist.length) return false;
  return newest(src) > oldest(dist);
}

export function realDeps(opts: {
  pluginRoot: string;
  liveAgents: () => number;
  releaseLock: () => void;
  logFile: string;
  log: (s: string) => void;
}): Deps {
  const repoRoot = path.resolve(opts.pluginRoot, '..', '..');
  return {
    read: () => readSnapshot(opts.pluginRoot),
    srcNewer: () => sourcesNewer(opts.pluginRoot),
    canBuild: () =>
      fs.existsSync(path.join(opts.pluginRoot, 'build.mjs')) &&
      fs.existsSync(path.join(repoRoot, 'node_modules', '.bin', 'esbuild')),
    build: () => {
      execFileSync('pnpm', ['build'], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], timeout: 5 * 60e3 });
    },
    liveAgents: opts.liveAgents,
    log: opts.log,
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
