// `dispatch.mjs update-plugin`: replace the installed copy of this plugin with the newest one the marketplace offers.
// `claude plugin update` does nothing while the version string stays the same, so the copy is refreshed by the
// sequence that works: marketplace update, uninstall, install. The dispatcher is paused first and nothing is removed
// while an agent runs (an agent has the plugin folder as `--add-dir` and runs `sf-*` from it). Every effect is
// injected (see Deps), so tests drive it without a real plugin install.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitSync } from './cli-sync.ts';

export interface Installed {
  id: string; // `sf@software-factory`
  sha: string | null; // gitCommitSha recorded at install
}

export interface Deps {
  installed(): Installed | null; // this plugin's entry in installed_plugins.json, found by its install path
  /** The commit an install of `<plugin>@<marketplace>` gets now: the head of the branch the plugin's source names. */
  expectedCommit(id: string): string | null;
  liveAgents(): number;
  running(): boolean; // a dispatcher holds the lock
  paused(): boolean; // dispatcher.paused in config.yml
  /** Runs a command and says whether it succeeded, with its last output line. */
  sh(cmd: string, args: string[]): { ok: boolean; out: string };
  sleep(ms: number): Promise<void>;
  log(s: string): void;
}

export interface Options {
  dryRun: boolean;
  waitSeconds: number; // how long to wait for running agents to finish once paused
  pluginRoot: string; // where this plugin runs from (the install path)
  node: string; // the node binary, for the dispatcher's own commands after the reinstall
}

export interface Result {
  ok: boolean;
  message: string;
}

const short = (sha: string | null): string => (sha ? sha.slice(0, 7) : 'unknown');

export async function updatePlugin(deps: Deps, o: Options): Promise<Result> {
  const inst = deps.installed();
  if (!inst) {
    return { ok: false, message: `this plugin (${o.pluginRoot}) is not in installed_plugins.json: nothing to update` };
  }
  const marketplace = inst.id.split('@')[1];
  if (!marketplace) return { ok: false, message: `cannot read the marketplace from the plugin id "${inst.id}"` };
  const dispatch = path.join(o.pluginRoot, 'dist', 'dispatch.mjs');
  const view = path.join(o.pluginRoot, 'dist', 'view.mjs');
  const wasRunning = deps.running();
  const wasPaused = deps.paused();
  const steps = [
    `claude plugin marketplace update ${marketplace}`,
    ...(wasPaused ? [] : [`pause the dispatcher (${view} pause)`]),
    `wait up to ${o.waitSeconds}s for ${deps.liveAgents()} running agent(s) to finish`,
    `claude plugin uninstall ${inst.id}`,
    `claude plugin install ${inst.id}`,
    `check the installed commit is the one the plugin's source points at`,
    ...(wasRunning && !wasPaused ? [`restart the dispatcher, then resume it`] : []),
  ];
  if (o.dryRun) {
    return {
      ok: true,
      message: `installed ${short(inst.sha)}; would run:\n${steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}`,
    };
  }

  // 1. Refresh the marketplace clone (read-only for the install), then see whether anything is newer.
  const upd = deps.sh('claude', ['plugin', 'marketplace', 'update', marketplace]);
  if (!upd.ok) return { ok: false, message: `marketplace update failed: ${upd.out}` };
  const head = deps.expectedCommit(inst.id);
  if (!head) return { ok: false, message: `cannot read the newest commit of ${inst.id} from its marketplace source` };
  if (inst.sha === head) return { ok: true, message: `already at ${short(head)}: nothing to update` };

  // 2. Pause and let running agents finish; give the old state back if they do not.
  if (!wasPaused) {
    const p = deps.sh(o.node, [view, 'pause']);
    if (!p.ok) return { ok: false, message: `could not pause the dispatcher: ${p.out}` };
  }
  const giveBack = (): void => {
    if (!wasPaused) deps.sh(o.node, [view, 'resume']);
  };
  const deadline = Date.now() + o.waitSeconds * 1000;
  let live = deps.liveAgents();
  while (live > 0 && Date.now() < deadline) {
    deps.log(`waiting for ${live} running agent(s) to finish`);
    await deps.sleep(5000);
    live = deps.liveAgents();
  }
  if (live > 0) {
    giveBack();
    return {
      ok: false,
      message: `${live} agent(s) still running after ${o.waitSeconds}s: nothing was removed${wasPaused ? '' : ' and the dispatcher is resumed'}`,
    };
  }

  // 3. Replace the copy. From here a failure leaves the dispatcher paused: without the plugin it cannot run.
  const un = deps.sh('claude', ['plugin', 'uninstall', inst.id]);
  if (!un.ok) {
    giveBack();
    return { ok: false, message: `uninstall failed, nothing changed: ${un.out}` };
  }
  const ins = deps.sh('claude', ['plugin', 'install', inst.id]);
  if (!ins.ok) {
    return {
      ok: false,
      message: `INSTALL FAILED after the uninstall: ${ins.out}. The dispatcher is left paused. Run: claude plugin install ${inst.id}`,
    };
  }
  const now = deps.installed();
  if (!now || now.sha !== head) {
    return {
      ok: false,
      message: `installed ${short(now?.sha ?? null)} but expected ${short(head)}; the dispatcher is left paused`,
    };
  }

  // 4. Back to what it was: a dispatcher that was running and not paused is restarted onto the new code and resumed.
  if (wasRunning && !wasPaused) {
    const r = deps.sh(o.node, [dispatch, 'restart']);
    if (!r.ok)
      return { ok: false, message: `updated to ${short(head)}, but the restart failed: ${r.out}; left paused` };
    deps.sh(o.node, [view, 'resume']);
  } else if (!wasPaused) {
    deps.sh(o.node, [view, 'resume']);
  }
  return {
    ok: true,
    message: `updated ${short(inst.sha)} -> ${short(head)}${wasRunning ? '; dispatcher restarted' : ''}`,
  };
}

function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The repository a marketplace plugin source is fetched from; null when it is part of the marketplace itself. */
function sourceUrl(source: any): string | null {
  const url: unknown = source?.url ?? source?.repo;
  if (typeof url !== 'string') return null;
  return /^[\w.-]+\/[\w.-]+$/.test(url) ? `https://github.com/${url}.git` : url; // `owner/name` shorthand
}

/** The commit `ref` (a branch or tag; an annotated tag's commit) names in a remote repository. */
function remoteCommit(cwd: string, url: string, ref: string): string | null {
  const out = gitSync(cwd, 'ls-remote', '--', url, ref, `${ref}^{}`);
  const refs = new Map(out.split('\n').map((l) => l.split('\t').reverse() as [string, string]));
  const names = ref === 'HEAD' ? [ref] : [`refs/heads/${ref}`, `refs/tags/${ref}^{}`, `refs/tags/${ref}`];
  return names.map((n) => refs.get(n)).find(Boolean) ?? null;
}

/** The real effects: Claude Code's plugin files under `$CLAUDE_CONFIG_DIR` (default `~/.claude`), `git` and `claude`. */
export function realDeps(opts: {
  pluginRoot: string;
  liveAgents: () => number;
  running: () => boolean;
  paused: () => boolean;
}): Deps {
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'plugins');
  return {
    installed() {
      const plugins = readJson(path.join(dir, 'installed_plugins.json'))?.plugins ?? {};
      for (const [id, entries] of Object.entries<any>(plugins)) {
        const e = (Array.isArray(entries) ? entries : []).find(
          (x) => path.resolve(String(x?.installPath ?? '')) === path.resolve(opts.pluginRoot),
        );
        if (e) return { id, sha: typeof e.gitCommitSha === 'string' ? e.gitCommitSha : null };
      }
      return null;
    },
    expectedCommit(id) {
      const [plugin, name = ''] = id.split('@');
      const loc = readJson(path.join(dir, 'known_marketplaces.json'))?.[name]?.installLocation;
      if (typeof loc !== 'string') return null;
      const manifest = readJson(path.join(loc, '.claude-plugin', 'marketplace.json'));
      const source = manifest?.plugins?.find((p: any) => p?.name === plugin)?.source;
      const url = sourceUrl(source);
      try {
        // A plugin fetched from elsewhere (e.g. a `release` branch) is not at the clone's commit.
        if (!url) return gitSync(loc, 'rev-parse', 'HEAD') || null;
        if (typeof source.sha === 'string') return source.sha;
        return remoteCommit(loc, url, typeof source.ref === 'string' ? source.ref : 'HEAD');
      } catch {
        return null;
      }
    },
    liveAgents: opts.liveAgents,
    running: opts.running,
    paused: opts.paused,
    sh(cmd, args) {
      const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 5 * 60e3 });
      const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
      return { ok: r.status === 0, out: text.split('\n').pop() ?? '' };
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    log: (s) => console.log(s),
  };
}
