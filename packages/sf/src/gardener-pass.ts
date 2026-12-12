// The gardener's step of the dispatcher pass (docs/GARDENER.md, "When it runs"). Every pass, for a repo listed in
// `gardener.tools`: close gardener pull requests left open too long and record the ones that ended, build the
// gate input and ask `gardenerMayStart`; when it says start, scan the repo's next due directory and, with findings,
// start the run in the background (the pass never waits for the agent) and publish it when it ends.
// A run counts as a running agent (`liveGardeners`, lib-procs.ts) from the moment its record is written.
import fs from 'node:fs';
import path from 'node:path';
import { resolveRepo } from '@software-factory/core';
import type { Config, Task } from '@software-factory/core';
import { STATE, WITH_GARDENER, WORKSPACE, taskStore, ts, run } from './lib.ts';
import { liveGardeners } from './lib-procs.ts';
import { readView } from './ci.ts';
import { gardenerMayStart } from './idle.ts';
import { scanNext, listFiles, type ScanTool } from './gardener-scan.ts';
import { loadState, saveState, stateFor, treeHash } from './gardener-state.ts';
import { ENTRIES, type EntryKind } from './gardener-entries.ts';
import type { ToolSpec } from './gardener-tools.ts';
import { recordRunEnd, recordPrEnd, type PrState } from './gardener-done.ts';
import { expireGardenerPrs, directoryOfTitle, type OpenGardenerPr } from './agents/gardener-expire.ts';
import { runManagedGardener, type ManagedRun } from './agents/gardener-lifecycle.ts';
import { publishGardenerRun } from './agents/gardener-publish.ts';

type Say = (line: string) => void;

/** Test seams; the defaults are the real agent, the real pull request state and the real clock. */
export interface GardenerSeams {
  agent?: ManagedRun['agent'];
  prState?: (pr: string, repo: string) => Promise<PrState>;
  publish?: Parameters<typeof publishGardenerRun>[0]['publish'];
  now?: () => number;
}
let seams: GardenerSeams = {};
export const setGardenerSeams = (s: GardenerSeams): void => {
  seams = s;
};

const REST_MS = 60 * 60e3; // after "every directory is done", look again after this long
const FAILED_MS = 6 * 3600e3; // a directory whose run failed, was rejected or blocked waits this long
let restUntil = 0;
const coolUntil = new Map<string, number>();
let inFlight: Promise<void> | null = null;

/** Resolves when the run in the background (if any) has ended and been recorded. */
export const settleGardener = async (): Promise<void> => {
  while (inFlight) await inFlight;
};
export const resetGardener = (): void => {
  restUntil = 0;
  coolUntil.clear();
};

const gardenerDir = (): string => path.join(STATE, 'gardener');
const now = (): number => (seams.now ?? Date.now)();

/** A tool entry is a built-in kind (`spelling`) or a command printing `file:line: message` lines. */
const GENERIC: ToolSpec = {
  command: '',
  okExitCodes: [0, 1, 2],
  format: { kind: 'regex', pattern: '^(?<file>[^:\\s]+):(?<line>\\d+)(?::\\d+)?:\\s*(?<message>.+)$' },
};
export const toolsOf = (entries: readonly string[]): ScanTool[] =>
  entries.map((e) => ({ name: e, spec: e in ENTRIES ? ENTRIES[e as EntryKind] : { ...GENERIC, command: e } }));

/** Directories that directly hold tracked files (the repo root is left out: it would cover every file). */
async function directoriesOf(repo: string): Promise<string[]> {
  const dirs = new Set<string>();
  for (const f of await listFiles(repo, '.')) {
    const d = path.posix.dirname(f);
    if (d !== '.') dirs.add(d);
  }
  return [...dirs];
}

const openedAt = (t: Task): number => {
  const s = Date.parse(String(t.fm.started ?? ''));
  if (!Number.isNaN(s)) return s;
  try {
    const st = fs.statSync(t.file);
    return st.birthtimeMs || st.mtimeMs;
  } catch {
    return now();
  }
};

/** Gardener pull requests still open: records the ended ones, closes the expired ones, returns what is left. */
async function openPrs(cfg: Config, say: Say): Promise<number> {
  const open: OpenGardenerPr[] = [];
  for (const t of taskStore.list(WITH_GARDENER)) {
    if (t.source !== 'gardener' || !t.fm.pr || ['done', 'cancelled'].includes(String(t.fm.status))) continue;
    const r = resolveRepo(String(t.fm.repo ?? ''), WORKSPACE);
    const directory = directoryOfTitle(t.title);
    if (!r.ok || directory === null) {
      open.push({ file: t.file, pr: String(t.fm.pr), repo: r.path, directory: directory ?? '.', openedAt: now() });
      continue;
    }
    const pr = String(t.fm.pr);
    let st: PrState = 'open';
    try {
      st = await recordPrEnd({
        pr,
        repo: r.path,
        directory,
        dirHash: t.fm.dir_hash ? String(t.fm.dir_hash) : undefined,
        gardenerDir: gardenerDir(),
        state:
          seams.prState ??
          (async (p, rp) => {
            const s = (await readView(rp, p)).state;
            return s === 'MERGED' ? 'merged' : s === 'CLOSED' ? 'closed' : 'open';
          }),
      });
    } catch (e) {
      say(`${t.name}: gardener could not read pull request ${pr}: ${String((e as Error).message).split('\n')[0]}`);
    }
    if (st === 'open')
      open.push({
        file: t.file,
        pr,
        repo: r.path,
        directory,
        dirHash: t.fm.dir_hash ? String(t.fm.dir_hash) : undefined,
        openedAt: openedAt(t),
      });
  }
  if (!open.length) return 0;
  const res = await expireGardenerPrs({ cfg, prs: open, gardenerDir: gardenerDir(), now: seams.now });
  for (const f of res.closed) say(`${path.basename(f, '.md')}: gardener pull request expired, closed`);
  for (const f of res.failed) say(`${path.basename(f.file, '.md')}: gardener could not close it: ${f.error}`);
  return open.length - res.closed.length;
}

/** Runs the gardener to its end and records the result; never throws. */
async function runAndRecord(o: {
  cfg: Config;
  repo: string;
  directory: string;
  findings: Parameters<typeof runManagedGardener>[0]['findings'];
  name: string;
  say: Say;
}): Promise<void> {
  const { cfg, repo, directory, findings, name, say } = o;
  try {
    const outcome = await runManagedGardener({
      repo,
      directory,
      findings,
      cfg,
      name,
      workspace: WORKSPACE,
      agent: seams.agent,
    });
    const state = loadState(gardenerDir());
    state.lastRun = ts().slice(0, 10);
    saveState(gardenerDir(), state);
    if (outcome.kind === 'running') return;
    if (outcome.kind === 'nothing') await recordRunEnd({ outcome, repo, directory, gardenerDir: gardenerDir() });
    else if (outcome.kind === 'committed') {
      const dirHash = (await treeHash(repo, directory)) ?? '';
      const p = await publishGardenerRun({ outcome, repo, directory, dirHash, findings, cfg, publish: seams.publish });
      say(
        p.kind === 'published'
          ? `${p.task}: gardener pull request ${p.pr ?? '(not published)'}`
          : `${name}: gardener ${p.kind === 'failed' ? p.error : p.reason}`,
      );
    } else coolUntil.set(`${repo}:${directory}`, now() + FAILED_MS);
  } catch (e) {
    coolUntil.set(`${repo}:${directory}`, now() + FAILED_MS);
    say(`${name}: gardener run failed: ${String((e as Error).message).split('\n')[0]}`);
  }
}

/**
 * The gardener's step. `freeSlots` and `readyTodo` are what is left after the pass started its own agents.
 * With no `gardener.tools` it does nothing at all (no file, git or gh access).
 */
export async function gardenerStep(
  cfg: Config,
  o: { say: Say; dry: boolean; freeSlots: number; readyTodo: number },
): Promise<void> {
  const repos = Object.entries(cfg.gardener.tools).filter(([, l]) => Array.isArray(l) && l.length > 0);
  if (!repos.length) return;
  const { say, dry } = o;
  const log = (l: string): void => say(l);
  const mayStart = (open: number) =>
    gardenerMayStart({
      freeSlots: cfg.dispatcher.paused ? 0 : o.freeSlots,
      readyTodo: o.readyTodo,
      runningGardeners: inFlight ? 1 : liveGardeners(),
      openGardenerPrs: open,
    });
  if (dry) {
    if (mayStart(0).start) log('gardener: idle capacity, would look for a directory to tidy');
    return;
  }
  const open = await openPrs(cfg, log);
  if (!mayStart(open).start || now() < restUntil) return;

  for (const [name, entries] of repos) {
    const r = resolveRepo(name, WORKSPACE);
    if (!r.ok) {
      log(`gardener: repo ${name} is not usable: ${r.error}`);
      continue;
    }
    const tools = toolsOf(entries);
    const state = stateFor(
      gardenerDir(),
      tools.map((t) => t.spec),
    );
    const scan = await scanNext({
      repoDir: r.path,
      directories: await directoriesOf(r.path),
      state,
      tools,
      maxFiles: cfg.gardener.max_files,
    });
    if (scan.kind === 'rest') {
      restUntil = now() + REST_MS;
      continue;
    }
    for (const e of scan.errors) log(`gardener: ${name}: ${e}`);
    if (scan.kind === 'clean') {
      saveState(gardenerDir(), scan.state);
      return; // one directory per pass: the next one is looked at on the next pass
    }
    if ((coolUntil.get(`${r.path}:${scan.directory}`) ?? 0) > now()) return;
    const runName = `garden-${now().toString(36)}`;
    log(`${runName}: starting gardener on ${name}/${scan.directory} (${scan.findings.length} finding(s))`);
    inFlight = runAndRecord({
      cfg,
      repo: r.path,
      directory: scan.directory,
      findings: scan.findings,
      name: runName,
      say: (l) => console.log(`[${ts()}] ${l}`),
    }).finally(() => {
      inFlight = null;
    });
    return;
  }
}
