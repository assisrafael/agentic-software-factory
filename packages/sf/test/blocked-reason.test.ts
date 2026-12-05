import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const walk = (d: string): string[] =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
  });

test('every status: blocked write in src sets a blocked_reason from the vocabulary', async () => {
  process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'br-'));
  const { BLOCKED_REASONS } = await import('../src/lib.ts');
  const used = new Set<string>();
  const bad: string[] = [];
  for (const f of walk(src)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/status: 'blocked'([^}]*)/g)) {
      const r = /blocked_reason: '(\w+)'/.exec(m[1] as string);
      if (r && (BLOCKED_REASONS as readonly string[]).includes(r[1] as string)) used.add(r[1] as string);
      else bad.push(`${path.relative(src, f)}: ${m[0].slice(0, 60)}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.deepEqual([...used].sort(), [...BLOCKED_REASONS].sort());
});

test('setFields drops blocked_reason when the task leaves blocked', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-'));
  process.env.FACTORY_CONTROL = dir;
  const { setFields } = await import('../src/lib.ts');
  const f = path.join(dir, 'P-0001-a.md');
  fs.writeFileSync(f, '---\nstatus: blocked\nblocked_reason: needs_human\n---\n\n# a\n');
  setFields(f, { status: 'todo' });
  const t = fs.readFileSync(f, 'utf8');
  assert.match(t, /status: todo/);
  assert.doesNotMatch(t, /blocked_reason: \S/);
});

test('every status: blocked write in src also stores a blocked_detail', () => {
  const bad: string[] = [];
  for (const f of walk(src)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/status: 'blocked',/g)) {
      if (!/blocked_detail: blockedDetail\(/.test(text.slice(m.index, m.index + 400)))
        bad.push(`${path.relative(src, f)}: ${text.slice(m.index, m.index + 60)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('blockedDetail takes the first line, redacts and caps it', async () => {
  process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'br-'));
  const { blockedDetail } = await import('../src/lib.ts');
  assert.equal(blockedDetail('journal: dropped 4 entries\nsecond line'), 'journal: dropped 4 entries');
  assert.equal(blockedDetail('x'.repeat(500)).length, 200);
});

test('blocked_detail survives later Log lines and is cleared when the task leaves blocked', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-'));
  process.env.FACTORY_CONTROL = dir;
  const { setFields, appendLog, blockedDetail } = await import('../src/lib.ts');
  const f = path.join(dir, 'P-0001-a.md');
  fs.writeFileSync(f, '---\nstatus: doing\n---\n\n# a\n\n## Log\n\n- 2026-01-01 00:00 started\n');
  setFields(f, {
    status: 'blocked',
    blocked_reason: 'builder_failed',
    blocked_detail: blockedDetail('the real reason'),
  });
  appendLog(f, 'later noise');
  let t = fs.readFileSync(f, 'utf8');
  assert.match(t, /blocked_detail: the real reason/);
  setFields(f, { status: 'todo' });
  t = fs.readFileSync(f, 'utf8');
  assert.doesNotMatch(t, /blocked_detail: \S/);
  assert.doesNotMatch(t, /blocked_reason: \S/);
});
