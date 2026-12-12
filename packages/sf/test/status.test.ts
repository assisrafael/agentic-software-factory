import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-status-'));
const control = path.join(root, 'control');
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', '');
w('projects/alpha/project.md', '---\nid: AL\nstatus: active\npriority: high\n---\n# Alpha\n');
w('projects/beta/project.md', '---\nid: BE\nstatus: active\npriority: high\n---\n# Beta\n');
w('projects/alpha/tasks/AL-0001-fin.md', '---\nstatus: done\n---\n\n# Fin\n');
w(
  'projects/alpha/tasks/AL-0002-blk.md',
  '---\nstatus: blocked\nblocked_reason: builder_failed\n---\n\n# Blk\n\n## Log\n- 2026-01-01 11:00 blocked: builder ended without a result\n- 2026-01-01 12:00 other\n',
);
w(
  'projects/alpha/tasks/AL-0004-det.md',
  '---\nstatus: blocked\nblocked_reason: builder_failed\nblocked_detail: the real reason\n---\n\n# Det\n\n## Log\n- 2026-01-01 11:00 blocked: the real reason\n- 2026-01-01 12:00 later noise\n',
);
w('projects/alpha/tasks/AL-0003-hum.md', '---\nstatus: todo\nassignee: human\ncheck: test -d /tmp\n---\n\n# Hum\n');
w('projects/beta/tasks/BE-0001-x.md', '---\nstatus: todo\n---\n\n# X\n');
process.env.FACTORY_CONTROL = control;
const { statusRows, formatRow, summarize } = await import('../src/status.ts');
const { COMMANDS, usageLine } = await import('../src/commands.ts');

test('--open omits done tasks', () => {
  const names = statusRows({ open: true }).map((r) => r.task);
  assert.ok(!names.includes('AL-0001-fin'));
  assert.ok(statusRows().some((r) => r.task === 'AL-0001-fin'));
});

test('--project filters', () => {
  assert.deepEqual(
    statusRows({ project: 'BE' }).map((r) => r.task),
    ['BE-0001-x'],
  );
});

test('rows are JSON-serializable', () => {
  const back = JSON.parse(JSON.stringify({ tasks: statusRows() }));
  assert.equal(back.tasks.length, 5);
});

test('a blocked task shows its reason and detail', () => {
  const r = statusRows().find((x) => x.task === 'AL-0002-blk')!;
  assert.equal(r.blocked_reason, 'builder_failed');
  assert.match(formatRow(r), /\[builder_failed\] blocked: builder ended without a result/);
});

test('a blocked task prefers blocked_detail over the last Log line', () => {
  const r = statusRows().find((x) => x.task === 'AL-0004-det')!;
  assert.equal(r.blocked_detail, 'the real reason');
  assert.match(formatRow(r), /\[builder_failed\] the real reason/);
});

test('an open human task shows its check', () => {
  const r = statusRows().find((x) => x.task === 'AL-0003-hum')!;
  assert.match(formatRow(r), /\[check: test -d \/tmp\]/);
  assert.match(summarize(statusRows()), /tasks: 1 done, 1 blocked, 2 todo|blocked: AL-0002-blk/);
});

test('usage lists every command', () => {
  for (const c of ['resolve', 'history', 'graph', 'trace', 'task', 'project']) assert.ok(usageLine().includes(c));
  assert.ok(COMMANDS.length > 10);
});

test('a PR waiting on a CI fix task names the task and the signature', async () => {
  w(
    'projects/beta/tasks/BE-0002-wait.md',
    '---\nstatus: blocked\nblocked_reason: dep_ci_fix\nblocked_detail: waiting for X\nci_heal_fix: AD-0001-fix\nci_heal_key: ci12345678\n---\n\n# W\n',
  );
  const { statusRows: rows } = await import('../src/status.ts');
  const r = rows().find((x) => x.task === 'BE-0002-wait');
  assert.match(r?.note ?? '', /\[dep_ci_fix\] waiting on CI fix task AD-0001-fix \(signature ci12345678\)/);
});
