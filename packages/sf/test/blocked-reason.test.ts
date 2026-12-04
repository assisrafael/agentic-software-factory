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
