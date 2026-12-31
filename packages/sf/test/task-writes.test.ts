import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// No task or project file is written outside the write module (packages/core/src/tasks/write.ts):
// a write call whose target is a task/project file variable fails here.
const root = fileURLToPath(new URL('../../', import.meta.url));
const walk = (d: string): string[] =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
  });

test('writeFileSync/appendFileSync/renameSync never target a task or project file outside write.ts', () => {
  const bad: string[] = [];
  const re = /\b(writeFileSync|appendFileSync|renameSync|writeFile|appendFile|rename)\(\s*([^,)]+)/g;
  for (const f of [...walk(path.join(root, 'sf/src')), ...walk(path.join(root, 'core/src'))]) {
    if (f.endsWith(path.join('tasks', 'write.ts'))) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(re))
      if (/\.file\b|project\.md|tasks?Dir|taskFile/.test(m[2] as string))
        bad.push(`${path.relative(root, f)}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});
