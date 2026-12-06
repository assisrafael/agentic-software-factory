import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { historyOf } from '../src/history.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-hist-'));
const ev = path.join(dir, 'events.jsonl');
const rows: object[] = [];
for (let i = 0; i < 300; i++) rows.push({ t: 1000 + i, type: 'cmd', task: 'T1', kind: 'git status', ms: 5, ok: true });
for (let i = 0; i < 50; i++) rows.push({ t: 1000 + i, type: 'pass', task: 'T1', ms: 3 });
rows.push({ t: 2000, type: 'cmd', task: 'T1', kind: 'git fetch', ms: 120000, ok: false });
rows.push({ t: 3000, type: 'status', task: 'T1', from: 'todo', to: 'doing' });
fs.writeFileSync(ev, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');

test('timeline hides successful commands and passes, shows failed commands', () => {
  const items = historyOf('T1', '# T\n', ev);
  assert.deepEqual(
    items.map((i) => i.text),
    ['git fetch failed after 120 s', 'status todo -> doing'],
  );
});

test('the last 100 items keep the meaningful events', () => {
  const more = Array.from({ length: 98 }, (_, i) => ({ t: 4000 + i, type: 'review_started', task: 'T1', round: i }));
  fs.appendFileSync(ev, more.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const last = historyOf('T1', '# T\n', ev).slice(-100);
  assert.equal(last.length, 100);
  assert.equal(last[0]?.text, 'git fetch failed after 120 s');
});
