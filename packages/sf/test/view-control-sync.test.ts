import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-view-sync-'));
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  paused: false\n');
const stateFile = path.join(control, '.dispatcher', 'control-sync.json');
const put = (v: object) => {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(v));
};

const { buildView } = await import('../src/view.ts');

test('without a sync state the view says nothing about it', () => {
  const v = buildView(Date.now());
  assert.ok(!v.notes.some((n) => /factory folder/.test(n)));
  assert.ok(!v.attention.some((n) => /factory folder/.test(n)));
});

test('a good sync shows its time as a note, not under NEEDS YOU', () => {
  put({ mode: 'push', last_ok: '2026-01-01T10:00:00.000Z', last_attempt: '2026-01-01T10:00:00.000Z', problem: null });
  const v = buildView(Date.now());
  assert.ok(v.notes.includes('factory folder last synced 2026-01-01 10:00'));
  assert.ok(!v.attention.some((n) => /factory folder/.test(n)));
});

test('a conflict or failed push is listed under NEEDS YOU with the last sync time', () => {
  put({
    mode: 'push',
    last_ok: '2026-01-01T10:00:00.000Z',
    last_attempt: '2026-01-01T11:00:00.000Z',
    problem: 'rebase onto origin/main conflicts, local commits kept; resolve by hand',
  });
  const v = buildView(Date.now());
  const line = v.attention.find((n) => /factory folder not synced/.test(n));
  assert.ok(line, 'a NEEDS YOU line');
  assert.match(line!, /last synced 2026-01-01 10:00/);
  assert.match(line!, /conflicts/);
});
