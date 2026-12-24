import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-show-'));
const control = path.join(root, 'control');
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', '');
w('projects/alpha/project.md', '---\nid: AL\nstatus: active\npriority: high\n---\n# Alpha\n\n## Goal\nX.\n');
w(
  'projects/alpha/tasks/AL-0001-blk.md',
  '---\nstatus: blocked\nblocked_reason: builder_failed\nrework_round: 2\nci_round: 1\nretries: 3\nci_state: red\n---\n\n# Blk\n\n## Log\n- 2026-01-01 10:00 started\n- 2026-01-01 11:00 blocked: builder ended without a result\n',
);
w(
  'projects/alpha/tasks/AL-0002-det.md',
  '---\nstatus: blocked\nblocked_reason: builder_failed\nblocked_detail: the real reason\n---\n\n# Det\n\n## Log\n- 2026-01-01 11:00 blocked: the real reason\n- 2026-01-01 12:00 later noise\n',
);
const logs = path.join(control, '.dispatcher/logs');
fs.mkdirSync(logs, { recursive: true });
const out = (result: string, is_error: boolean) =>
  JSON.stringify({
    result,
    is_error,
    subtype: 'success',
    total_cost_usd: 1.5,
    usage: { input_tokens: 5, output_tokens: 6 },
  });
fs.writeFileSync(path.join(logs, 'AL-0001-blk.out.json'), out('all done', false));
fs.writeFileSync(path.join(logs, 'AL-0001-blk.out.2026-01-01T10-00-00-000Z.failed.json'), out('API overloaded', true));
fs.writeFileSync(path.join(logs, 'AL-0001-blk.review.out.json'), out('review text', false));
process.env.FACTORY_CONTROL = control;
const { showTask, formatShow, taskLogs, formatLogs } = await import('../src/taskshow.ts');
const { readUsage } = await import('../src/agents/run.ts');
const { historyOf } = await import('../src/history.ts');

test('readUsage copies result, denials and cost, redacted and cut', () => {
  const f = path.join(root, 'o.json');
  fs.writeFileSync(
    f,
    JSON.stringify({
      result: 'x'.repeat(600) + ' ghp_' + 'a'.repeat(36),
      is_error: true,
      subtype: 'error_max_turns',
      total_cost_usd: 0.25,
      permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'rm -rf x' } }],
    }),
  );
  const u = readUsage(f)!;
  assert.equal(u.result!.length, 500);
  assert.equal(u.is_error, true);
  assert.equal(u.subtype, 'error_max_turns');
  assert.equal(u.cost_usd, 0.25);
  assert.match(u.permission_denials[0]!, /^Bash: .*rm -rf/);
});

test('history shows the new fields of a finished event', () => {
  const ev = path.join(root, 'ev.jsonl');
  fs.writeFileSync(
    ev,
    JSON.stringify({
      t: 1,
      type: 'builder_finished',
      task: 'T',
      wall_ms: 1000,
      usage: {
        models: ['m'],
        in: 1,
        out: 1,
        is_error: true,
        subtype: 'x',
        result: 'boom',
        cost_usd: 2,
        permission_denials: ['Bash: a'],
      },
    }) + '\n',
  );
  const t = historyOf('T', '', ev)[0]!.text;
  assert.match(t, /ERROR \(x\)/);
  assert.match(t, /1 permission denial/);
  assert.match(t, /\$2\.00/);
  assert.match(t, /result: boom/);
});

test('task show', () => {
  const ev = path.join(control, '.dispatcher/events.jsonl');
  fs.writeFileSync(
    ev,
    JSON.stringify({
      t: 5,
      type: 'builder_finished',
      task: 'AL-0001-blk',
      usage: {
        is_error: true,
        subtype: 'error_max_turns',
        result: 'ran out',
        cost_usd: 1.5,
        permission_denials: ['Bash: x'],
      },
    }) + '\n',
  );
  const s = showTask('AL-0001');
  assert.ok(s.phase);
  assert.equal(s.blocked_reason, 'builder_failed');
  assert.match(s.blocked_log!, /blocked: builder ended/);
  assert.equal(s.rounds.rework, 2);
  assert.equal(s.last_run!.result, 'ran out');
  assert.equal(s.last_run!.is_error, true);
  assert.deepEqual(s.last_run!.permission_denials, ['Bash: x']);
  const text = formatShow(s);
  assert.match(text, /\(phase /);
  assert.match(text, /blocked reason: builder_failed/);
  assert.match(text, /result: ran out/);
  JSON.parse(JSON.stringify(s));
});

test('task show prefers blocked_detail over the last Log line', () => {
  assert.equal(showTask('AL-0002').blocked_log, 'the real reason');
});

test('task logs lists runs and failed copies', () => {
  const l = taskLogs('AL-0001', {});
  assert.deepEqual(
    l.entries.map((e) => e.kind),
    ['builder', 'review'],
  );
  assert.equal(l.entries[0]!.result, 'all done');
  assert.equal(l.failed.length, 1);
  assert.equal(l.failed[0]!.result, 'API overloaded');
  assert.match(formatLogs(l.entries, l.failed), /failed copies:/);
  assert.equal(taskLogs('AL-0001', { kind: 'review' }).entries.length, 1);
  assert.equal(taskLogs('AL-0001', { all: true }).entries.length, 3);
  assert.throws(() => taskLogs('AL-0001', { kind: 'nope' }), /--kind/);
});
