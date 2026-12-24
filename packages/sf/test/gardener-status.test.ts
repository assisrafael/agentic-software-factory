// The gardener's status line: idle, running, days since the last run, the open pull request; nothing when the
// gardener is not configured; and the dispatcher log has a line for a run's start and end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gs-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { gardenerStatus, formatGardener } = await import('../src/gardener-status.ts');
const { runManagedGardener } = await import('../src/agents/gardener-lifecycle.ts');

const DAY = 24 * 3600e3;
const NOW = Date.UTC(2026, 11, 11);
const cfg = (configured = true) => {
  const c = structuredClone(DEFAULTS) as any;
  if (configured) c.gardener.tools = { repo: ['lint'] };
  return c;
};
const fresh = () => {
  const d = fs.mkdtempSync(path.join(root, 'd-'));
  const events = path.join(d, 'events.jsonl');
  const gardenerDir = path.join(d, 'gardener');
  return { d, events, gardenerDir, stateDir: d };
};
const input = (f: ReturnType<typeof fresh>, extra: object = {}) => ({
  cfg: cfg(),
  tasks: [] as any[],
  gardenerDir: f.gardenerDir,
  stateDir: f.d,
  eventsFile: f.events,
  now: NOW,
  ...extra,
});

test('not configured: no gardener status', () => {
  const f = fresh();
  assert.equal(gardenerStatus(input(f, { cfg: cfg(false) })), null);
});

test('idle and never run', () => {
  const g = gardenerStatus(input(fresh()))!;
  assert.deepEqual(g, { state: 'idle', last_run_days: null, pr: null });
  assert.equal(formatGardener(g), 'gardener: idle, never run');
});

test('last run in days, from the finished events', () => {
  const f = fresh();
  fs.writeFileSync(
    f.events,
    [NOW - 5 * DAY, NOW - 3 * DAY - 1000].map((t) => JSON.stringify({ t, type: 'gardener_finished' })).join('\n') +
      '\n',
  );
  const g = gardenerStatus(input(f))!;
  assert.equal(g.last_run_days, 3);
  assert.equal(formatGardener(g), 'gardener: idle, last run 3 days ago');
});

test('last run from the state file when there are no events', () => {
  const f = fresh();
  fs.mkdirSync(f.gardenerDir);
  fs.writeFileSync(
    path.join(f.gardenerDir, 'state.json'),
    JSON.stringify({ config: 'x', hashes: {}, position: null, lastRun: '2026-12-10' }),
  );
  assert.equal(gardenerStatus(input(f))!.last_run_days, 1);
});

test('running when a run record belongs to a live process', () => {
  const f = fresh();
  fs.mkdirSync(path.join(f.d, 'gardener-runs'));
  fs.writeFileSync(path.join(f.d, 'gardener-runs', 'a.json'), JSON.stringify({ pid: process.pid }));
  const g = gardenerStatus(input(f))!;
  assert.equal(g.state, 'running');
  assert.match(formatGardener(g), /^gardener: running/);
});

test('shows the open pull request, not a closed one', () => {
  const f = fresh();
  const rec = (status: string, pr: string) => ({ source: 'gardener', fm: { status, pr } });
  const g = gardenerStatus(
    input(f, { tasks: [rec('cancelled', 'https://x/pull/1'), rec('review', 'https://x/pull/2')] }),
  )!;
  assert.equal(g.pr, 'https://x/pull/2');
  assert.match(formatGardener(g), /open pull request https:\/\/x\/pull\/2$/);
  assert.equal(gardenerStatus(input(f, { tasks: [rec('done', 'https://x/pull/3')] }))!.pr, null);
});

test('the log has a line for the start and the end of a run', async () => {
  const repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  const sh = (...a: string[]) => execFileSync('git', ['-C', repo, ...a]);
  sh('init', '-q', '-b', 'main');
  sh('config', 'user.email', 'a@b.c');
  sh('config', 'user.name', 'a');
  fs.writeFileSync(path.join(repo, 'src', 'a.ts'), 'x\n');
  sh('add', '.');
  sh('commit', '-qm', 'init');
  const lines: string[] = [];
  const r = await runManagedGardener({
    repo,
    directory: 'src',
    findings: [],
    workspace: root,
    cfg: cfg(),
    name: 'g-log',
    stateDir: root,
    say: (l: string) => lines.push(l),
    agent: async () => 'nothing',
  } as any);
  assert.ok(lines.some((l) => /g-log: gardener started/.test(l)));
  assert.equal(r.kind, 'nothing');
  assert.ok(lines.some((l) => /g-log: gardener finished: /.test(l)));
});
