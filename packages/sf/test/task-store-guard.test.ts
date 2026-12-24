// Task files are read and written only through the TaskStore. This scans the engine and core sources and fails
// when a file outside the store implementation calls a task-file helper (setFields, appendLog, ...) directly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HELPERS = ['setFields', 'appendLog', 'appendLogOnce', 'updateTask', 'createTaskFile', 'readTask'];
// A bare call (`setFields(`) or an import-as alias (`setFields as coreSetFields`); `store.setFields(` is fine.
const DIRECT = new RegExp(`(^|[^.\\w])(${HELPERS.join('|')})\\s*\\(|\\b(${HELPERS.join('|')})\\s+as\\s+\\w+`);

// The store implementation and its wrappers: the only files allowed to use the helpers directly.
export const ALLOWED = new Set([
  'packages/core/src/tasks/write.ts', // the helpers themselves
  'packages/core/src/tasks/files.ts', // reads task files
  'packages/core/src/tasks/store.ts', // the file store
  'packages/core/src/tasks/index.ts', // re-exports
  'packages/sf/src/lib-tasks.ts', // the engine's store wrappers (status events, snapshot refresh)
]);

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });

/** Offending `file:line` entries in the given sources (path relative to the repo root -> text). */
export const violations = (sources: Map<string, string>): string[] => {
  const out: string[] = [];
  for (const [rel, text] of sources) {
    if (ALLOWED.has(rel)) continue;
    text.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      if (DIRECT.test(line)) out.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  return out;
};

const load = (): Map<string, string> => {
  const m = new Map<string, string>();
  for (const pkg of ['core', 'sf'])
    for (const f of walk(path.join(pkgs, pkg, 'src')))
      m.set(path.relative(path.dirname(pkgs), f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8'));
  return m;
};

test('task files are written only through the TaskStore', () => {
  const v = violations(load());
  assert.deepEqual(v, [], `task-file helpers used outside the store (use taskStore.<method>):\n${v.join('\n')}`);
});

test('the guard names a new engine file that calls a helper directly', () => {
  const m = load();
  m.set('packages/sf/src/new-engine.ts', "import { setFields } from './lib.ts';\nsetFields(t.file, { a: 1 });\n");
  const v = violations(m);
  assert.equal(v.length, 1);
  assert.match(v[0]!, /^packages\/sf\/src\/new-engine\.ts:2:/);
});

test('every allowed exception still exists', () => {
  for (const f of ALLOWED)
    assert.ok(fs.existsSync(path.join(path.dirname(pkgs), f)), `${f} is gone: drop it from ALLOWED`);
});
