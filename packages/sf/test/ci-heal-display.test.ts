import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-heal-disp-'));
const { ciHealLine, ciHealAlerts, CI_HEAL_EVENTS } = await import('../src/view.ts');

const now = Date.now();
const ev = (type: string, task: string, extra: object = {}, t = now - 1000) => ({ type, task, t, ...extra });

test('each CI heal action type has a display line', () => {
  const evs = [
    ev('ci_verdict', 'AA-0001-x', { verdict: 'real', why: 'no match' }),
    ev('ci_heal_rerun', 'AA-0002-x', { verdict: 'infra', rerun: 1 }),
    ev('ci_heal_fix_filed', 'AA-0009-fix', { signature: 'ci1', for: 'AA-0003-x', mode: 'propose' }),
    ev('ci_heal_waiting', 'AA-0004-x', { signature: 'ci1', fix: 'AA-0009-fix' }),
    ev('ci_heal_retry', 'AA-0005-x', { signature: 'ci1', fix: 'AA-0009-fix' }),
    ev('ci_format_round', 'AA-0006-x', { free: 1, round: 0 }),
    ev('review_recovered', 'AA-0007-x', { round: 1, limit: 2, sha: 'abc1234' }),
  ];
  assert.deepEqual(
    evs.map((e) => e.type),
    CI_HEAL_EVENTS,
  );
  const lines = evs.map((e) => ciHealLine(e));
  assert.match(lines[0] as string, /verdict real/);
  assert.match(lines[1] as string, /re-ran failed jobs/);
  assert.match(lines[2] as string, /fix task filed.*propose/);
  assert.match(lines[3] as string, /waits on CI fix task AA-0009-fix/);
  assert.match(lines[4] as string, /retried once/);
  assert.match(lines[5] as string, /only for formatting.*free round/);
  assert.match(lines[6] as string, /AA-0007.*sent back for rework round 1 of 2.*abc1234.*no agent/);
  assert.equal(ciHealLine(ev('status', 'x')), null);
});

test('alerts: latest per task, expired and finished tasks dropped', () => {
  const rows = [
    { name: 'AA-0001-x', status: 'review' },
    { name: 'AA-0002-x', status: 'done' },
    { name: 'AA-0003-x', status: 'blocked' },
  ];
  const out = ciHealAlerts(
    [
      ev('ci_heal_rerun', 'AA-0001-x', { verdict: 'flaky', rerun: 1 }, now - 5000),
      ev('ci_heal_waiting', 'AA-0001-x', { fix: 'AA-0009-fix' }, now - 2000),
      ev('ci_heal_rerun', 'AA-0002-x', { verdict: 'infra' }),
      ev('ci_verdict', 'AA-0003-x', { verdict: 'real', why: 'w' }, now - 4 * 3600000),
      ev('ci_heal_fix_filed', 'AA-0009-fix', { for: 'AA-0003-x', signature: 's', mode: 'auto' }),
    ],
    rows,
    now,
  );
  assert.deepEqual(
    out.map((a) => a.task),
    ['AA-0001-x', 'AA-0003-x'],
  );
  assert.match(out[0]?.text ?? '', /waits on CI fix task/);
});
