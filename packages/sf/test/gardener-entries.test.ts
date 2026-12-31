import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gentries-'));
const e = await import('../src/gardener-entries.ts');
const t = await import('../src/gardener-tools.ts');

// Recorded tool output.
const TYPOS = [
  'docs/guide.md:12:5: `recieve` -> `receive`',
  'packages/sf/src/a.ts:3:10: `teh` -> `the`, `them`',
  '',
].join('\n');
const OXLINT = [
  "packages/sf/src/b.ts:1:10: Identifier 'join' is imported but never used. [Warning/eslint(no-unused-vars)]",
  '',
  '1 problem',
].join('\n');
const KNIP = [
  'Unused files (1): packages/sf/src/old.ts',
  'Unused dependencies (1): package.json: left-pad',
  'Unused exports (2): packages/sf/src/c.ts: foo, bar',
].join('\n');

test('spelling output becomes findings', () => {
  assert.deepEqual(t.parseOutput(TYPOS, e.ENTRIES.spelling.format), [
    { file: 'docs/guide.md', line: 12, message: '`recieve` -> `receive`' },
    { file: 'packages/sf/src/a.ts', line: 3, message: '`teh` -> `the`, `them`' },
  ]);
});

test('unused-import output becomes findings', () => {
  const f = t.parseOutput(OXLINT, e.ENTRIES['unused-imports'].format);
  assert.deepEqual(f, [
    {
      file: 'packages/sf/src/b.ts',
      line: 1,
      message: "Identifier 'join' is imported but never used. [Warning/eslint(no-unused-vars)]",
    },
  ]);
});

test('dead-code output becomes findings', () => {
  const f = t.parseOutput(KNIP, e.ENTRIES['dead-code'].format) as t.Finding[];
  assert.deepEqual(
    f.map((x) => [x.file, x.line, x.message]),
    [
      ['packages/sf/src/old.ts', 0, 'Unused files'],
      ['package.json', 0, 'Unused dependencies'],
      ['packages/sf/src/c.ts', 0, 'Unused exports'],
    ],
  );
});

test('empty tool output means no findings', () => {
  for (const k of e.ENGINE_REPO_KINDS) assert.deepEqual(t.parseOutput('', e.ENTRIES[k].format), []);
});

test('a repo without a dead-code entry gets no dead-code findings', async () => {
  assert.deepEqual(
    e.entriesFor(['spelling', 'unused-imports']).map(([k]) => k),
    ['spelling', 'unused-imports'],
  );
  assert.deepEqual(e.entriesFor([]), []);
  assert.deepEqual(e.entriesFor(['nonsense']), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gentries-d-'));
  assert.deepEqual(await e.runEntries(dir, []), []);
});

test('the engine repo has all three entries, each with a command', () => {
  assert.deepEqual(
    e.entriesFor(e.ENGINE_REPO_KINDS).map(([k]) => k),
    ['spelling', 'unused-imports', 'dead-code'],
  );
  for (const [, s] of e.entriesFor(e.ENGINE_REPO_KINDS)) assert.ok(s.command.length > 0);
});
