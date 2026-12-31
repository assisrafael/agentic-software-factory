import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-vd-'));
const control = path.join(root, 'control');
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return f;
};
w('config.yml', '');
w('.factory-version', '1\n');
w('projects/alpha/project.md', '---\nid: AL\nstatus: active\npriority: high\n---\n# Alpha project\n\n## Goal\nShip.\n');
w(
  'projects/alpha/tasks/AL-0001-first.md',
  '---\nstatus: todo\ndepends_on: [AL-0002, X-0001]\nnote: bad\x01value\x1b[31m\n---\n\n# First task\n\n## Goal\nDo it.\n\ttabbed\x07\n',
);
w('projects/alpha/tasks/AL-0002-second.md', '---\nstatus: done\n---\n\n# Second task\n');
w('projects/alpha/tasks/AL-0010-tenth.md', '---\nstatus: todo\n---\n\n# Tenth task\n');
w('projects/alpha/tasks/AL-0011-big.md', `---\nstatus: todo\n---\n\n# Big\n\n${'x'.repeat(300 * 1024)}\n`);
w('tasks/ADHOC-0001-x.md', '---\nstatus: todo\n---\n\n# Ad hoc\n');
process.env.FACTORY_CONTROL = control;
const { taskDetail, projectDetail, traceText } = await import('../src/view.ts');
const { repoOf } = await import('../src/lib.ts');

const snapshot = () =>
  fs
    .readdirSync(control, { recursive: true })
    .map(String)
    .sort()
    .map((f) => {
      const p = path.join(control, f);
      return fs.statSync(p).isFile() ? `${f}:${fs.statSync(p).mtimeMs}` : f;
    })
    .join('\n');

test('a task by full name', () => {
  const d: any = taskDetail('AL-0002-second');
  assert.equal(d.kind, 'task');
  assert.equal(d.name, 'AL-0002-second');
  assert.equal(d.title, 'Second task');
  assert.equal(d.project, 'AL');
  assert.deepEqual(d.frontmatter, { status: 'done' });
  assert.equal(d.body.trim(), '# Second task');
  assert.ok(d.updated > 0);
});

test('a task by id prefix, with frontmatter as strings', () => {
  const d: any = taskDetail('AL-0001');
  assert.equal(d.name, 'AL-0001-first');
  assert.equal(d.frontmatter.depends_on, '[AL-0002, X-0001]');
  assert.ok(d.body.includes('## Goal') && !d.body.includes('status: todo'));
  assert.ok(d.body.includes('\ttabbed'));
});

test('an ad hoc task has an empty project', () => {
  assert.equal((taskDetail('ADHOC-0001') as any).project, '');
});

test('a project by id and by name', () => {
  const a: any = projectDetail('AL');
  const b: any = projectDetail('alpha');
  for (const d of [a, b]) {
    assert.equal(d.kind, 'project');
    assert.equal(d.project, 'AL');
    assert.equal(d.name, 'alpha');
    assert.equal(d.frontmatter.priority, 'high');
    assert.ok(d.body.includes('## Goal'));
  }
});

test('unknown name', () => {
  assert.match((taskDetail('NOPE-0001') as any).error, /no task/);
  assert.match((projectDetail('nope') as any).error, /no project/);
});

test('ambiguous prefix', () => {
  const e = (taskDetail('AL-001') as any).error;
  assert.match(e, /ambiguous/);
  assert.ok(e.includes('AL-0010-tenth') && e.includes('AL-0011-big'));
});

test('path traversal and non-plain names are refused', () => {
  for (const q of ['../config', '..', '', 'a/b', 'projects/alpha/project', '..\\x', '/etc/passwd', undefined]) {
    assert.ok((taskDetail(q as any) as any).error, `task ${q}`);
    assert.ok((projectDetail(q as any) as any).error, `project ${q}`);
  }
});

test('a large body is cut with a note', () => {
  const d: any = taskDetail('AL-0011');
  assert.ok(Buffer.byteLength(d.body) < 200 * 1024 + 200);
  assert.match(d.body, /\[… cut: the file is larger than 200 KB\]$/);
});

test('control characters are stripped from values and body', () => {
  const d: any = taskDetail('AL-0001');
  assert.equal(d.frontmatter.note, 'badvalue[31m');
  assert.ok(!/[\x00-\x08\x0b-\x1f\x7f]/.test(d.body));
});

test('the CLI prints JSON, exits 0 on errors and writes nothing', () => {
  const before = snapshot();
  const view = path.join(import.meta.dirname, '../src/view.ts');
  const run = (...a: string[]) =>
    JSON.parse(execFileSync(process.execPath, [view, ...a], { env: process.env, encoding: 'utf8' }));
  assert.equal(run('task', 'AL-0002').kind, 'task');
  assert.equal(run('project', 'AL').kind, 'project');
  assert.ok(run('task', '../x').error);
  assert.ok(run('task').error);
  assert.equal(snapshot(), before);
});

test('a task detail and the view list assumptions and decisions from the Log', () => {
  w(
    'projects/alpha/tasks/AL-0020-records.md',
    '---\nstatus: doing\n---\n\n# Records\n\n## Log\n\n- 2026-12-04 04:10 assumption: A\x01B\n- 2026-12-04 04:11 decision: chose X\n- 2026-12-04 04:12 plain line\n',
  );
  const d = taskDetail('AL-0020');
  assert.ok(!('error' in d));
  if ('error' in d) return;
  assert.deepEqual(d.records, [
    { kind: 'assumption', ts: '2026-12-04 04:10', text: 'AB' },
    { kind: 'decision', ts: '2026-12-04 04:11', text: 'chose X' },
  ]);
});

test('taskDetail carries no trace; traceText answers on demand', async () => {
  const d = taskDetail('AL-0002') as Record<string, unknown>;
  assert.equal('trace' in d, false);
  const t = (await traceText('AL-0002')) as { trace: string };
  assert.match(t.trace, /AL-0002/);
  assert.ok('error' in ((await traceText('nope-x')) as object));
});

test('taskDetail merges the Log and the task events into one ordered timeline', () => {
  w(
    'projects/alpha/tasks/AL-0030-timeline.md',
    '---\nstatus: review\n---\n\n# Timeline\n\n## Log\n\n- 2026-12-05 21:00 dispatcher started builder\n- 2026-12-05 21:30 merged PR\n',
  );
  const t = (h: number, m: number) => new Date(2026, 11, 5, h, m, 30).getTime();
  const ev = (o: object) => JSON.stringify(o);
  fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
  fs.writeFileSync(
    path.join(control, '.dispatcher', 'events.jsonl'),
    [
      ev({ t: t(21, 10), task: 'AL-0030-timeline', type: 'review_started', round: 1 }),
      ev({ t: t(21, 0), task: 'AL-0030-timeline', type: 'builder_started', round: 1 }),
      ev({ t: t(21, 10), task: 'OTHER', type: 'blocked' }),
      'torn{',
    ].join('\n') + '\n',
  );
  const d = taskDetail('AL-0030');
  assert.ok(!('error' in d));
  if ('error' in d) return;
  const tl = d.timeline ?? [];
  assert.deepEqual(
    tl.map((i) => `${i.source}: ${i.text}`),
    [
      'event: builder started (round 1)',
      'log: dispatcher started builder',
      'event: review started (round 1)',
      'log: merged PR',
    ],
  );
});

test('taskDetail says what a waiting task waits for: dependencies, overlap, paused project', () => {
  w('projects/alpha/tasks/AL-0040-dep.md', '---\nstatus: todo\ndepends_on: [AL-0002, AL-0010]\n---\n\n# Dep\n');
  const dep: any = taskDetail('AL-0040');
  assert.deepEqual(dep.waitsFor, ['dependencies not done: AL-0010']);

  w('projects/alpha/tasks/AL-0041-overlap.md', '---\nstatus: todo\nrepo: .\ntouches: [src/a.ts]\n---\n\n# Overlap\n');
  fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
  fs.writeFileSync(
    path.join(control, '.dispatcher', 'footprints.json'),
    JSON.stringify({
      at: Date.now(),
      inflight: [{ name: 'AL-0099-run', repo: repoOf({ fm: { repo: '.' } } as any), files: ['src/a.ts'] }],
    }),
  );
  const ov: any = taskDetail('AL-0041');
  assert.ok(
    ov.waitsFor.some((x: string) => x.startsWith('overlaps AL-0099-run')),
    JSON.stringify(ov.waitsFor),
  );

  w('projects/beta/project.md', '---\nid: BE\nstatus: paused\n---\n# Beta\n');
  w('projects/beta/tasks/BE-0001-p.md', '---\nstatus: todo\n---\n\n# P\n');
  const pp: any = taskDetail('BE-0001');
  assert.deepEqual(pp.waitsFor, ['project BE is paused']);

  assert.deepEqual((taskDetail('AL-0002') as any).waitsFor, []);
});

test('facts carry the last review findings and the cost and tokens of each run', () => {
  w(
    'projects/alpha/tasks/AL-0050-facts.md',
    '---\nstatus: review\n---\n\n# Facts\n\n## Review\n\n### Round 1 (2026-12-05) - changes_requested\n\n- must-fix `src/a.ts:3`: old problem\n\n### Round 2 (2026-12-06) - changes_requested\n\n- must-fix `src/b.ts:7`: broken thing\n- nit: rename it\n',
  );
  const ev = (o: object) => JSON.stringify(o);
  fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
  fs.writeFileSync(
    path.join(control, '.dispatcher', 'events.jsonl'),
    [
      ev({ t: 1, task: 'AL-0050-facts', type: 'builder_finished', usage: { in: 100, out: 50, cost_usd: 0.5 } }),
      ev({ t: 2, task: 'AL-0050-facts', type: 'reviewer_finished', usage: { in: 10, out: 5 } }),
      ev({ t: 3, task: 'AL-0050-facts', type: 'builder_started' }),
      ev({ t: 4, task: 'OTHER', type: 'builder_finished', usage: { in: 1, out: 1 } }),
    ].join('\n') + '\n',
  );
  const d: any = taskDetail('AL-0050');
  assert.equal(d.facts.review.round, 2);
  assert.equal(d.facts.review.verdict, 'changes_requested');
  assert.deepEqual(
    d.facts.review.findings.map((f: any) => `${f.severity} ${f.where}: ${f.text}`),
    ['must-fix src/b.ts:7: broken thing', 'nit : rename it'],
  );
  assert.deepEqual(d.facts.runs, [
    { role: 'builder', round: 1, tokens: 150, cost: 0.5, secs: null },
    { role: 'reviewer', round: 1, tokens: 15, cost: null, secs: null },
  ]);
});

test('facts degrade quietly without a Review section or runs', () => {
  const d: any = taskDetail('AL-0010');
  assert.equal(d.facts.review, null);
  assert.deepEqual(d.facts.runs, []);
});

test('a failed latest review after an earlier approval gives one problem line that says which is current', () => {
  w(
    'projects/alpha/tasks/AL-0060-failed.md',
    '---\nstatus: review\nreview_verdict: failed\n---\n\n# Failed\n\n## Review\n\n### Round 1 (2026-12-05) - approved\n',
  );
  const d: any = taskDetail('AL-0060');
  assert.equal(d.facts.reviewNote, 'latest review failed (round 1 approved earlier)');
  assert.equal(
    d.facts.problem,
    'Review failed: the reviewer could not record its verdict; latest review failed (round 1 approved earlier)',
  );
  assert.match(d.facts.chip, /^review/);
});

test('a task with no problem has no problem line', () => {
  w(
    'projects/alpha/tasks/AL-0061-fine.md',
    '---\nstatus: review\nreview_verdict: approved\n---\n\n# Fine\n\n## Review\n\n### Round 1 (2026-12-05) - approved\n',
  );
  const d: any = taskDetail('AL-0061');
  assert.equal(d.facts.problem, '');
  assert.equal(d.facts.reviewNote, '');
});

test('a blocked task states its cause, cut at a word boundary', () => {
  w(
    'projects/alpha/tasks/AL-0062-blocked.md',
    `---\nstatus: blocked\nblocked_reason: ci_failed\nblocked_detail: ${'word '.repeat(60)}\n---\n\n# Blocked\n`,
  );
  const d: any = taskDetail('AL-0062');
  assert.match(d.facts.problem, /^Blocked: ci_failed — word( word)*…$/);
});

test('the timeline marks routine events minor, replaces <worktree> and runs carry round and time', () => {
  w(
    'projects/alpha/tasks/AL-0063-tl.md',
    '---\nstatus: review\n---\n\n# TL\n\n## Log\n\n- 2026-12-05 21:00 dispatcher started builder in <worktree>\n',
  );
  const ev = (o: object) => JSON.stringify(o);
  const n = 'AL-0063-tl';
  fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
  fs.appendFileSync(
    path.join(control, '.dispatcher', 'events.jsonl'),
    [
      ev({ t: 5, task: n, type: 'cmd', kind: 'git rev-parse', ms: 5, ok: false }),
      ev({ t: 6, task: n, type: 'journal_applied', entries: 1 }),
      ev({ t: 7, task: n, type: 'status', from: 'doing', to: 'review' }),
      ev({ t: 8, task: n, type: 'builder_finished', wall_ms: 61000, usage: { in: 1, out: 1 } }),
      ev({ t: 9, task: n, type: 'builder_finished', wall_ms: 5000, usage: { in: 1, out: 1 } }),
    ].join('\n') + '\n',
  );
  const d: any = taskDetail('AL-0063');
  const minor = d.timeline.filter((i: any) => i.minor).map((i: any) => i.text);
  assert.deepEqual(minor, ['git rev-parse failed after 0 s', 'journal applied']);
  const major = d.timeline.filter((i: any) => !i.minor).map((i: any) => i.text);
  assert.ok(major.some((t: string) => t === 'dispatcher started builder in AL-0063-tl'));
  assert.ok(major.includes('status doing -> review'));
  assert.ok(!JSON.stringify(d.timeline).includes('<worktree>'));
  assert.deepEqual(
    d.facts.runs.map((r: any) => [r.role, r.round, r.secs]),
    [
      ['builder', 1, 61],
      ['builder', 2, 5],
    ],
  );
});
