import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gscan-'));
const s = await import('../src/gardener-scan.ts');
const st = await import('../src/gardener-state.ts');
type Finding = { file: string; line: number; message: string };

const spec = { command: 'x', format: { kind: 'jsonl' as const } };
const fakeRun = (found: Finding[]) => async () => ({ ok: true as const, findings: found });
const base = (over: Record<string, unknown> = {}) => ({
  repoDir: '.',
  directories: ['src', 'lib', 'docs'],
  state: st.emptyState('c'),
  tools: [{ name: 't', spec }],
  maxFiles: 10,
  hashOf: async (d: string) => `h-${d}`,
  filesOf: async (d: string) => [`${d}/a.ts`, `${d}/b.ts`, `${d}/c.ts`],
  runToolFn: fakeRun([]),
  ...over,
});

test('picks the first due directory alphabetically', async () => {
  const r = await s.scanNext(base());
  assert.equal(r.kind, 'clean');
  assert.equal((r as { directory: string }).directory, 'docs');
});

test('skips directories that are not due and rests when none is', async () => {
  const state = { ...st.emptyState('c'), hashes: { docs: 'h-docs' } };
  const r = await s.scanNext(base({ state }));
  assert.equal((r as { directory: string }).directory, 'lib');
  const all = { ...st.emptyState('c'), hashes: { docs: 'h-docs', lib: 'h-lib', src: 'h-src' } };
  assert.equal((await s.scanNext(base({ state: all }))).kind, 'rest');
});

test('a directory with no findings is nothing to fix and its hash is recorded', async () => {
  const r = await s.scanNext(base());
  assert.equal(r.kind, 'clean');
  assert.equal(r.state.hashes.docs, 'h-docs');
});

test('findings are returned with their directory', async () => {
  const found = [{ file: 'docs/a.ts', line: 2, message: 'm' }];
  const r = await s.scanNext(base({ runToolFn: fakeRun(found) }));
  assert.equal(r.kind, 'findings');
  if (r.kind === 'findings') {
    assert.deepEqual(r.findings, [{ ...found[0], directory: 'docs', tool: 't' }]);
    assert.equal(r.partial, false);
  }
});

test('a large directory is worked in subsets across runs', async () => {
  const files = ['d/a', 'd/b', 'd/c', 'd/d', 'd/e'];
  const found = files.map((file) => ({ file, line: 1, message: 'm' }));
  const common = { directories: ['d'], maxFiles: 2, filesOf: async () => files, runToolFn: fakeRun(found) };
  const r1 = await s.scanNext(base(common));
  assert.ok(r1.kind === 'findings' && r1.partial);
  assert.deepEqual(r1.kind === 'findings' && r1.findings.map((f) => f.file), ['d/a', 'd/b']);
  assert.deepEqual(r1.state.position, { dir: 'd', cursor: 'd/b' });
  assert.equal(r1.state.hashes.d, undefined);
  const r2 = await s.scanNext(base({ ...common, state: r1.state }));
  assert.deepEqual(r2.kind === 'findings' && r2.findings.map((f) => f.file), ['d/c', 'd/d']);
  const r3 = await s.scanNext(base({ ...common, state: r2.state }));
  assert.ok(r3.kind === 'findings' && !r3.partial);
  assert.deepEqual(r3.kind === 'findings' && r3.findings.map((f) => f.file), ['d/e']);
  assert.equal(r3.state.position, null);
  assert.equal(r3.state.hashes.d, 'h-d');
});

test('a dependency finding belongs to the directory the tool reports', async () => {
  const found = [{ file: 'lib/package.json', line: 4, message: 'outdated' }];
  const tools = [{ name: 'deps', spec, dependency: true }];
  const r = await s.scanNext(base({ tools, runToolFn: fakeRun(found) }));
  assert.ok(r.kind === 'findings');
  if (r.kind === 'findings') {
    assert.equal(r.directory, 'docs');
    assert.equal(r.findings[0]!.directory, 'lib');
  }
});

test('a failing tool is reported and leaves the directory due', async () => {
  const bad = async () => ({ ok: false as const, error: 'boom', findings: [] as [] });
  const r = await s.scanNext(base({ runToolFn: bad }));
  assert.equal(r.kind, 'clean');
  if (r.kind === 'clean') assert.deepEqual(r.errors, ['t: boom']);
  assert.equal(r.state.hashes.docs, undefined);
});
