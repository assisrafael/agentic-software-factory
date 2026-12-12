import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-view-'));
process.env.FACTORY_CONTROL = control;
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};

write('config.yml', 'dispatcher:\n  paused: false\n  max_parallel_workers: 3\n');
write('projects/demo/project.md', '---\nid: DEMO\nstatus: active\npriority: high\n---\n\n# Demo\n');
write(
  'projects/demo/tasks/DEMO-0001-first.md',
  '---\nstatus: done\n---\n\n# First\n\n## Log\n- 2026-01-01 10:00 done\n',
);
write('projects/demo/tasks/DEMO-0002-second.md', '---\nstatus: todo\ndepends_on: [DEMO-0001]\n---\n\n# Second\n');
write('projects/demo/tasks/DEMO-0003-third.md', '---\nstatus: todo\ndepends_on: [DEMO-0009]\n---\n\n# Third\n');
write(
  'projects/demo/tasks/DEMO-0004-fourth.md',
  '---\nstatus: blocked\n---\n\n# Fourth\n\n## Log\n- 2026-01-01 10:00 bad\u001b[31m thing\n',
);
write('tasks/ADHOC-1.md', '---\nstatus: review\nreview_verdict: approved\nmerge: manual\n---\n\n# Adhoc\n');
write('.dispatcher/metrics.tsv', 'DEMO-0001-first\tdone\t60000\t0\t5\t2000\t300\t1\t0\t0\t0\t\t1.25\n');

const { buildView, clean, age, kf, fit } = await import('../src/view.ts');

test('clean strips control characters', async () => {
  assert.equal(clean('a\u001b[31mb\u0000c\u007fd\ne'), 'a[31mbcde');
  assert.equal(clean(null), '');
  assert.equal(clean(42), '42');
});

test('formatting helpers', async () => {
  assert.equal(age(5), '5s');
  assert.equal(age(120), '2m');
  assert.equal(age(3700), '1h01m');
  assert.equal(kf(999), '999');
  assert.equal(kf(1500), '2k');
  assert.equal(kf(2_500_000), '2.5M');
  assert.equal(fit('abcdef', 4), 'abc…');
  assert.equal(fit('abc', 4), 'abc');
});

test('buildView on a fixture factory', async () => {
  const v = buildView(Date.now());
  assert.equal(v.running, false);
  assert.equal(v.paused, false);
  assert.equal(v.maxAgents, '3');
  assert.deepEqual(v.statusLine, { diskWarnMb: 51200, diskAlertMb: 20480, usage7dPct: 70 });
  assert.deepEqual(v.counts, { total: 5, cancelled: 0, doing: 0, review: 1, blocked: 1, todo: 2, done: 1 });
  const by = Object.fromEntries(v.rows.map((r) => [r.name, r]));
  assert.equal(by['DEMO-0001-first']?.info, 'took 1m');
  assert.equal(by['DEMO-0001-first']?.stats, '5t $1.25');
  assert.equal(by['DEMO-0002-second']?.info, 'ready');
  assert.equal(by['DEMO-0003-third']?.info, 'waits DEMO-0009');
  assert.equal(by['DEMO-0004-fourth']?.info, '! bad[31m thing');
  assert.equal(by['ADHOC-1']?.info.startsWith('approved · held for you'), true);
  assert.equal(by['ADHOC-1']?.project, '');
  assert.deepEqual(
    v.projects.map((p) => [p.id, p.name, p.counts.total]),
    [
      ['DEMO', 'demo', 4],
      ['', 'ad hoc', 1],
    ],
  );
  assert.ok(v.attention.some((a) => a.startsWith('DEMO-0004-fourth blocked:')));
  assert.ok(v.attention.some((a) => a.includes('ADHOC-1 approved, held for you')));
  assert.ok(v.attention.includes('dispatcher is not running, work is waiting'));
  assert.equal(v.totals, 'total 5t · $1.25 · 1m work');
  assert.ok(!/[\x00-\x1f\x7f]/.test(JSON.stringify(v.rows)));
});

const project = (name: string, id: string, status: string, tasks: string[]) => {
  fs.mkdirSync(path.join(control, 'projects', name, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(control, 'projects', name, 'project.md'),
    `---\nid: ${id}\nstatus: ${status}\npriority: medium\n---\n\n# ${name}\n`,
  );
  tasks.forEach((s, i) =>
    fs.writeFileSync(
      path.join(control, 'projects', name, 'tasks', `${id}-000${i + 1}-t.md`),
      `---\nstatus: ${s}\n---\n\n# t\n`,
    ),
  );
};

test('only an active project with every task done is flagged as complete', async () => {
  project('fin', 'FIN', 'active', ['done', 'done', 'cancelled']);
  project('todo-one', 'TOD', 'active', ['done', 'todo']);
  project('doing-one', 'DOI', 'active', ['done', 'doing']);
  project('review-one', 'REV', 'active', ['done', 'review']);
  project('blocked-one', 'BLK', 'active', ['done', 'blocked']);
  project('paused-one', 'PAU', 'paused', ['done']);
  project('draft-one', 'DRA', 'draft', ['done']);
  project('empty', 'EMP', 'active', []);
  const done = buildView(Date.now()).attention.filter((a: string) => a.includes('complete:'));
  assert.deepEqual(done, ['fin complete: close it with /sf:project:done FIN']);
});

test('a ready human task is yours: stage, attention line first, check result; waiting and agent tasks are not', async () => {
  write(
    'projects/demo/tasks/DEMO-0010-pages.md',
    '---\nstatus: todo\nassignee: human\ncheck: test -f pages.txt\n---\n\n# Enable GitHub Pages\n',
  );
  write(
    'projects/demo/tasks/DEMO-0011-wait.md',
    '---\nstatus: todo\nassignee: human\ndepends_on: [DEMO-0009]\n---\n\n# Waiting step\n',
  );
  write('.dispatcher/human-check-results.json', JSON.stringify({ 'DEMO-0010-pages': 'no pages yet' }));
  const v = buildView(Date.now());
  const by = Object.fromEntries(v.rows.map((r) => [r.name, r]));
  assert.equal(by['DEMO-0010-pages']?.stage, 'you');
  assert.equal(by['DEMO-0010-pages']?.assignee, 'human');
  assert.equal(by['DEMO-0011-wait']?.stage, 'todo');
  assert.equal(by['DEMO-0002-second']?.stage, 'todo');
  assert.equal(by['DEMO-0002-second']?.assignee, 'agent');
  assert.equal(v.rows[0]?.name, 'DEMO-0010-pages');
  assert.equal(
    v.attention[0],
    'DEMO-0010 needs you: Enable GitHub Pages · /sf:task:done DEMO-0010 · check: test -f pages.txt · check failing: no pages yet',
  );
  assert.equal(v.attention.filter((a) => a.includes('needs you')).length, 1);
  write('projects/demo/tasks/DEMO-0010-pages.md', '---\nstatus: done\nassignee: human\n---\n\n# Enable GitHub Pages\n');
  assert.equal(buildView(Date.now()).attention.filter((a) => a.includes('needs you')).length, 0);
});

test('a CI send-back reads "CI · rework queued", never "rework undefined queued"', async () => {
  write(
    'projects/demo/tasks/DEMO-0020-ci.md',
    '---\nstatus: todo\nci_round: 1\nrework_reason: ci\n---\n\n# CI send-back\n',
  );
  const v = buildView(Date.now());
  const row = v.rows.find((r) => r.name === 'DEMO-0020-ci');
  assert.ok(row);
  assert.ok(row.info.startsWith('CI · rework queued'), row.info);
  assert.ok(!row.info.includes('undefined'));
});

test('a blocked task shows blocked_detail in info and last, even after later Log lines', async () => {
  write(
    'projects/demo/tasks/DEMO-0020-det.md',
    '---\nstatus: blocked\nblocked_reason: builder_failed\nblocked_detail: the real reason\n---\n\n# Det\n\n## Log\n- 2026-01-01 10:00 blocked: the real reason\n- 2026-01-01 11:00 later noise\n',
  );
  const by = Object.fromEntries(buildView(Date.now()).rows.map((r) => [r.name, r]));
  assert.equal(by['DEMO-0020-det']?.info, '! [builder_failed] the real reason');
  assert.equal(by['DEMO-0020-det']?.last, 'the real reason');
  // an older task without blocked_detail falls back to the last Log line
  assert.equal(by['DEMO-0004-fourth']?.info, '! bad[31m thing');
});

const { createNotifier, parseEvents } = await import('../src/view.ts');

test('notifications: first load is silent, each transition fires once, a repeat fires none', async () => {
  const n = createNotifier();
  const ev = (type: string, task: string, t: number, extra = {}) => ({ type, task, t, ...extra });
  const old = [ev('status', 'A', 1, { to: 'blocked' }), ev('reviewer_finished', 'B', 2)];
  const rows = [{ name: 'H', stage: 'you', assignee: 'human' }];
  assert.deepEqual(n.next(rows, old), []);
  assert.deepEqual(n.next(rows, old), []);

  const events = [
    ...old,
    ev('status', 'C', 3, { to: 'blocked' }),
    ev('reviewer_finished', 'D', 4),
    ev('status', 'E', 5, { to: 'doing' }),
  ];
  const rows2 = [...rows, { name: 'H2', stage: 'you', assignee: 'human' }];
  const got = n.next(rows2, events);
  assert.deepEqual(got.map((x) => x.kind).sort(), ['blocked', 'human', 'review']);
  assert.deepEqual(got.map((x) => x.task).sort(), ['C', 'D', 'H2']);
  assert.deepEqual(n.next(rows2, events), []);
});

test('notifications: a re-review keeps one alert key per task, with the verdict of the latest review', async () => {
  const n = createNotifier();
  const ev = (t: number) => ({ type: 'reviewer_finished', task: 'ASY-0017-x', t });
  n.next([], []);
  const a = n.next([{ name: 'ASY-0017-x', stage: 'review', assignee: 'agent', verdict: 'changes_requested' }], [ev(1)]);
  const b = n.next([{ name: 'ASY-0017-x', stage: 'review', assignee: 'agent', verdict: 'approved' }], [ev(1), ev(2)]);
  assert.equal(a.length, 1);
  assert.equal(b.length, 1); // still one toast per new event
  assert.equal(a[0]?.alertKey, b[0]?.alertKey);
  assert.equal(a[0]?.alert, '✎ ASY-0017 changes requested');
  assert.equal(b[0]?.alert, '✓ ASY-0017 approved');
  assert.equal(b[0]?.at, 2);
});

test('alerts: expiry and moved-on tasks', async () => {
  const { movedOn, ALERT_TTL_MS } = await import('../src/view.ts');
  assert.equal(ALERT_TTL_MS, 3600000);
  for (const s of ['done', 'cancelled', 'merged']) assert.equal(movedOn(s), true);
  for (const s of ['review', 'blocked', undefined]) assert.equal(movedOn(s), false);
});

test('startDispatcher answers plainly', async () => {
  const src = fs.readFileSync(new URL('../src/view.ts', import.meta.url), 'utf8');
  assert.match(src, /return 'Dispatcher started';/);
});

test('notifications: a human task that stops being yours and returns fires again; parseEvents skips torn lines', async () => {
  const n = createNotifier();
  const yours = [{ name: 'H', stage: 'you', assignee: 'human' }];
  n.next([], []);
  assert.equal(n.next(yours, []).length, 1);
  assert.equal(n.next([], []).length, 0);
  assert.equal(n.next(yours, []).length, 1);
  assert.equal(parseEvents('{"task":"A","t":1,"type":"x"}\n{torn\n{"t":2}\n').length, 1);
});

test('cost per project and per day against max_usd', async () => {
  const day = (d: string) => Date.parse(`${d}T12:00:00Z`);
  const ev = (d: string, task: string, c: number) =>
    JSON.stringify({ t: day(d), type: 'builder_finished', task, usage: { in: 1, out: 1, cost_usd: c } });
  write(
    '.dispatcher/events.jsonl',
    [
      ev('2026-02-01', 'DEMO-0001-first', 1.5),
      ev('2026-02-01', 'DEMO-0002-second', 0.5),
      ev('2026-02-02', 'DEMO-0001-first', 2),
      ev('2026-02-02', 'ADHOC-1', 0.25),
    ].join('\n') + '\n',
  );
  write('projects/demo/project.md', '---\nid: DEMO\nstatus: active\npriority: high\nmax_usd: 8\n---\n\n# Demo\n');
  const v = buildView(Date.now());
  const demo = v.projects.find((p) => p.id === 'DEMO')!;
  assert.equal(demo.cost.usd, 4);
  assert.equal(demo.cost.maxUsd, 8);
  assert.equal(demo.cost.remaining, 4);
  assert.equal(demo.cost.share, 0.5);
  assert.deepEqual(demo.cost.perDay, [
    { day: '2026-02-01', usd: 2 },
    { day: '2026-02-02', usd: 2 },
  ]);
  const adhoc = v.projects.find((p) => p.name === 'ad hoc')!;
  assert.equal(adhoc.cost.usd, 0.25);
  assert.equal(adhoc.cost.maxUsd, null);
  assert.deepEqual(adhoc.cost.perDay, [{ day: '2026-02-02', usd: 0.25 }]);
});

test('missing cost file yields zeros', async () => {
  fs.rmSync(path.join(control, '.dispatcher/events.jsonl'));
  write('projects/demo/project.md', '---\nid: DEMO\nstatus: active\npriority: high\nmax_usd: 8\n---\n\n# Demo\n');
  const demo = buildView(Date.now()).projects.find((p) => p.id === 'DEMO')!;
  assert.deepEqual(demo.cost, { usd: 0, maxUsd: 8, tokens: 0, maxTokens: null, remaining: 8, share: 0, perDay: [] });
});

test('heldPrs lists held approved PRs with CI, verdict, reason and queued flag; the merge action passes refusals through', async () => {
  write(
    'tasks/HELD-1.md',
    '---\nstatus: review\nreview_verdict: approved\nmerge: manual\npr: https://x/pr/1\nci_state: green\n---\n\n# Manual\n',
  );
  write(
    'tasks/HELD-2.md',
    '---\nstatus: review\nreview_verdict: approved\nmerge: auto\nhuman_merge: .github/ci.yml\npr: https://x/pr/2\nci_state: red\n---\n\n# Protected\n',
  );
  write(
    'tasks/HELD-3.md',
    '---\nstatus: review\nreview_verdict: approved\nmerge: auto\npr: https://x/pr/3\n---\n\n# Auto\n',
  );
  write('.dispatcher/merge-release.json', JSON.stringify({ 'HELD-2': { at: '2026-01-01 10:00' } }));
  const v = buildView(Date.now());
  const by = Object.fromEntries(v.heldPrs.map((h) => [h.task, h]));
  assert.equal(by['HELD-3'], undefined);
  assert.deepEqual(
    [by['HELD-1']?.pr, by['HELD-1']?.ci, by['HELD-1']?.verdict, by['HELD-1']?.why, by['HELD-1']?.queued],
    ['https://x/pr/1', 'green', 'approved', 'merge: manual', false],
  );
  assert.deepEqual(
    [by['HELD-2']?.ci, by['HELD-2']?.why, by['HELD-2']?.paths, by['HELD-2']?.queued],
    ['red', 'protected path', '.github/ci.yml', true],
  );
  const { taskAction } = await import('../src/view.ts');
  assert.match(await taskAction('merge', 'HELD-1'), /has no PR to merge|no local branch/);
  assert.match(await taskAction('merge', 'NOPE'), /no task/);
});

test('approved task info says who merges: protected path, held label, manual, or the dispatcher', async () => {
  const mk = (n: string, fm: string) =>
    write(`tasks/${n}.md`, `---\nstatus: review\nreview_verdict: approved\npr: https://x/pr/9\n${fm}---\n\n# ${n}\n`);
  mk('INFO-1', 'merge: auto\nhuman_merge: .github/ci.yml\n');
  mk('INFO-2', 'merge: auto\nhuman_hold: needs a second look\n');
  mk('INFO-3', 'merge: manual\n');
  mk('INFO-4', 'merge: auto\n');
  const by = Object.fromEntries(buildView(Date.now()).rows.map((r) => [r.name, r.info]));
  assert.match(by['INFO-1']!, /^approved · held for you · protected path · /);
  assert.match(by['INFO-2']!, /^approved · held for you · needs a second look · /);
  assert.match(by['INFO-3']!, /^approved · held for you · merge: manual · /);
  assert.match(by['INFO-4']!, /^approved · merging · /);
});

test('weeklySummary: per week done, merged, cost, first-pass rate and cost per project; empty weeks are zeros', async () => {
  const { weeklySummary } = await import('../src/view.ts');
  const now = Date.parse('2026-12-09T12:00:00Z'); // Wednesday; week starts Monday 2026-12-07
  const ev = (t: string, type: string, task: string, more: Record<string, unknown> = {}) => ({
    t: Date.parse(t),
    type,
    task,
    ...more,
  });
  const owner = new Map([
    ['A-1', 'A'],
    ['A-2', 'A'],
    ['B-1', 'B'],
  ]);
  const events = [
    ev('2026-12-01T10:00:00Z', 'builder_finished', 'A-1', { usage: { cost_usd: 1.5 } }),
    ev('2026-12-02T10:00:00Z', 'done', 'A-1', { via: 'merged_by_dispatcher' }),
    ev('2026-12-03T10:00:00Z', 'sent_back', 'A-2', { reason: 'ci' }),
    ev('2026-12-08T10:00:00Z', 'reviewer_finished', 'B-1', { usage: { cost_usd: 2 } }),
    ev('2026-12-08T11:00:00Z', 'done', 'A-2', { via: 'merged_by_person' }),
    ev('2026-12-08T12:00:00Z', 'done', 'B-1', { via: 'done_by_hand' }),
    ev('2020-01-01T00:00:00Z', 'done', 'OLD', { via: 'merged_by_person' }),
  ];
  const r = weeklySummary(events, owner, now, 3);
  // the leading empty week (11-23) is dropped
  assert.deepEqual(
    r.weeks.map((w) => w.week),
    ['2026-11-30', '2026-12-07'],
  );
  assert.deepEqual(r.weeks[0], { week: '2026-11-30', done: 1, merged: 1, usd: 1.5, firstPass: 1, firstPassRate: 1 });
  assert.deepEqual(r.weeks[1], { week: '2026-12-07', done: 2, merged: 1, usd: 2, firstPass: 1, firstPassRate: 0.5 });
  assert.deepEqual(r.costPerProject, [
    { project: 'A', usd: [1.5, 0] },
    { project: 'B', usd: [0, 2] },
  ]);
  assert.deepEqual(
    r.days.map((d) => [d.day, d.done, d.usd]),
    [
      ['2026-12-01', 0, 1.5],
      ['2026-12-02', 1, 0],
      ['2026-12-08', 2, 2],
    ],
  );
  assert.deepEqual(r.costPerProjectDay, [
    { project: 'A', usd: [1.5, 0, 0] },
    { project: 'B', usd: [0, 0, 2] },
  ]);
  const empty = weeklySummary([], new Map(), now, 2);
  assert.deepEqual(empty.costPerProject, []);
  assert.deepEqual(empty.weeks, []);
  assert.deepEqual(empty.days, []);
});

test('buildView carries the weekly trend', async () => {
  const v = buildView(Date.now());
  assert.ok(v.weekly.weeks.length <= 12);
  assert.ok(Array.isArray(v.weekly.days));
});

test('notifications: a finished audit fires one notice with its own kind', async () => {
  const n = createNotifier();
  n.next([], []);
  const got = n.next([], [{ type: 'auditor_finished', task: 'AUD-0001-x', t: 5 }]);
  assert.equal(got.length, 1);
  assert.equal(got[0]?.kind, 'audit');
  assert.equal(got[0]?.alert, 'AUD-0001 audit finished');
});

test('sidebar row: an audit task shows its lens and finding count; others are unchanged', async () => {
  const { auditNote } = await import('../src/findings-view.ts');
  write('projects/demo/tasks/DEMO-0090-aud.md', '---\nstatus: doing\naudit: security\n---\n\n# Aud\n');
  const f = path.join(control, 'projects/demo/tasks/DEMO-0090-aud.md');
  assert.equal(auditNote(f, 'security'), 'audit security');
  const v = buildView(Date.now());
  const row = v.rows.find((r) => r.name === 'DEMO-0090-aud')!;
  assert.match(row.info, /audit security/);
  assert.doesNotMatch(v.rows.find((r) => r.name !== 'DEMO-0090-aud')?.info ?? '', /audit/);
});

test('attention items carry the ID, the PR number and the title without the long name; a project row keeps its id', () => {
  write(
    'tasks/APP-0021-long-name-here.md',
    '---\nstatus: blocked\nblocked_reason: ci\npr: https://github.com/o/r/pull/342\n---\n\n# Long name here\n',
  );
  write('tasks/APP-0022-no-pr.md', '---\nstatus: blocked\nblocked_reason: ci\n---\n\n# No pr\n');
  const items = buildView(Date.now()).attentionItems;
  const a = items.find((i) => i.target === 'APP-0021-long-name-here')!;
  assert.deepEqual([a.id, a.prNumber, a.pr], ['APP-0021', '#342', 'https://github.com/o/r/pull/342']);
  assert.ok(a.title.startsWith('blocked'), a.title);
  assert.ok(!a.title.includes('long-name-here'));
  const b = items.find((i) => i.target === 'APP-0022-no-pr')!;
  assert.deepEqual([b.id, b.prNumber, b.pr], ['APP-0022', '', '']);
});

test('buildView carries the status line thresholds from config.yml', async () => {
  const cfg = path.join(control, 'config.yml');
  const before = fs.readFileSync(cfg, 'utf8');
  try {
    fs.writeFileSync(cfg, `${before}status_line:\n  disk_warn_mb: 1000\n  disk_alert_mb: 500\n  usage_7d_pct: 55\n`);
    assert.deepEqual(buildView(Date.now()).statusLine, { diskWarnMb: 1000, diskAlertMb: 500, usage7dPct: 55 });
    fs.writeFileSync(cfg, `${before}status_line:\n  usage_7d_pct: high\n`);
    assert.equal(buildView(Date.now()).statusLine?.usage7dPct, 70);
  } finally {
    fs.writeFileSync(cfg, before);
  }
});
