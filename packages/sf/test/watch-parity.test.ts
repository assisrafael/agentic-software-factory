import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// `watch.ts --once` prints one full frame: every section the sidebar mod shows must be in it.
const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-watch-'));
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
write('config.yml', 'dispatcher:\n  paused: false\n  max_parallel_workers: 3\n');
write('projects/demo/project.md', '---\nid: DEMO\nstatus: active\npriority: high\nmax_usd: 10\n---\n\n# Demo\n');
write('projects/demo/tasks/DEMO-0001-first.md', '---\nstatus: done\n---\n\n# First\n');
write(
  'projects/demo/tasks/DEMO-0004-fourth.md',
  '---\nstatus: blocked\n---\n\n# Fourth\n\n## Log\n- 2026-01-01 10:00 bad\n',
);
write('tasks/ADHOC-1.md', '---\nstatus: review\nreview_verdict: approved\nmerge: manual\npr: 12\n---\n\n# Adhoc\n');
const now = Date.now();
write(
  '.dispatcher/events.jsonl',
  [
    { t: now - 1000, type: 'done', task: 'DEMO-0001-first', via: 'merged_by_dispatcher', usage: { cost_usd: 3.5 } },
    { t: now - 500, type: 'status', task: 'DEMO-0004-fourth', to: 'blocked' },
    { t: now - 400, type: 'reviewer_finished', task: 'ADHOC-1' },
  ]
    .map((e) => JSON.stringify(e))
    .join('\n') + '\n',
);

test('watch --once shows held PRs, notifications, cost and burn, attention groups and the weekly summary', () => {
  const out = execFileSync(
    process.execPath,
    [fileURLToPath(new URL('../src/watch.ts', import.meta.url)), '--once', '--no-color'],
    { env: { ...process.env, FACTORY_CONTROL: control }, encoding: 'utf8' },
  );
  assert.match(out, /ATTENTION GROUPS[\s\S]*merge 1/);
  assert.match(out, /HELD PRS[\s\S]*ADHOC-1[\s\S]*merge: manual/);
  assert.match(out, /NOTIFICATIONS[\s\S]*DEMO-0004-fourth is blocked/);
  assert.match(out, /review finished: ADHOC-1/);
  assert.match(out, /COST AND BURN[\s\S]*DEMO \$3\.50 of \$10\.00 \(35%\) · burn \$0\.50\/day · ~13d left/);
  assert.match(out, /WEEKLY SUMMARY[\s\S]*1 done · 1 merged · \$3\.50 · first pass 100%/);
});

test('watch --once shows the plan-usage line in its header, with the hold marker, and none without a reading', () => {
  const run = () =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('../src/watch.ts', import.meta.url)), '--once', '--no-color'],
      {
        env: { ...process.env, FACTORY_CONTROL: control },
        encoding: 'utf8',
      },
    );
  assert.doesNotMatch(run(), /5h [█░]{5}/);
  const limits = [
    { kind: 'five_hour', percentUsed: 62, resetsAt: new Date(Date.now() + 80 * 60_000 + 30_000).toISOString() },
    { kind: 'seven_day', percentUsed: 38, resetsAt: new Date(Date.now() + 72 * 3600_000 + 30_000).toISOString() },
  ];
  write('.dispatcher/usage.json', JSON.stringify({ at: Date.now(), limits }));
  const out = run();
  assert.match(out, /5h ███░░ 62% ↻1h2?\dm · 7d ██░░░ 38% ↻3d0h/);
  assert.doesNotMatch(out, /usage hold/);
  write('.dispatcher/limit', JSON.stringify({ until: Date.now() + 3600_000, message: 'limit' }));
  assert.match(run(), /⏸ usage hold until \d\d:\d\d UTC/);
});
