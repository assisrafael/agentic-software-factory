import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gtools-'));
const g = await import('../src/gardener-tools.ts');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gtools-d-'));
const script = (body: string) => {
  const p = path.join(dir, `fake-${Math.random().toString(36).slice(2)}.sh`);
  fs.writeFileSync(p, body);
  return `sh ${p}`;
};

test('json lines become findings', async () => {
  const command = script(
    `printf '%s\\n' '{"file":"a.ts","line":3,"message":"unused"}' '{"file":"b.ts","line":9,"message":"dead"}'`,
  );
  const r = await g.runTool(dir, { command, format: { kind: 'jsonl' } });
  assert.deepEqual(r, {
    ok: true,
    findings: [
      { file: 'a.ts', line: 3, message: 'unused' },
      { file: 'b.ts', line: 9, message: 'dead' },
    ],
  });
});

test('json lines with mapped fields', async () => {
  const command = script(`echo '{"loc":{"f":"b.ts"},"row":"7","text":"dead"}'`);
  const r = await g.runTool(dir, {
    command,
    format: { kind: 'jsonl', fields: { file: 'loc.f', line: 'row', message: 'text' } },
  });
  assert.deepEqual(r, { ok: true, findings: [{ file: 'b.ts', line: 7, message: 'dead' }] });
});

test('regex output becomes findings and a non-zero exit can be allowed', async () => {
  const command = script(`printf 'src/a.ts:12: unused export\\nnoise\\nsrc/b.ts:4: dead code\\n'; exit 1`);
  const format = { kind: 'regex' as const, pattern: '^(?<file>[^:]+):(?<line>\\d+): (?<message>.+)$' };
  const bad = await g.runTool(dir, { command, format });
  assert.equal(bad.ok, false);
  const r = await g.runTool(dir, { command, format, okExitCodes: [0, 1] });
  assert.deepEqual(r, {
    ok: true,
    findings: [
      { file: 'src/a.ts', line: 12, message: 'unused export' },
      { file: 'src/b.ts', line: 4, message: 'dead code' },
    ],
  });
});

test('failing tool, garbage and a missing command give an error and no findings', async () => {
  const jsonl = { kind: 'jsonl' as const };
  for (const command of [script('echo boom >&2; exit 2'), script('echo not json'), 'definitely-not-a-command-xyz']) {
    const r = await g.runTool(dir, { command, format: jsonl });
    assert.equal(r.ok, false);
    assert.deepEqual(r.findings, []);
    if (!r.ok) assert.ok(r.error.length > 0);
  }
  const noMatch = await g.runTool(dir, {
    command: script('echo hello'),
    format: { kind: 'regex', pattern: '^(?<file>x):(?<message>y)$' },
  });
  assert.equal(noMatch.ok, false);
});

test('empty output means no findings', async () => {
  const r = await g.runTool(dir, { command: script('true'), format: { kind: 'jsonl' } });
  assert.deepEqual(r, { ok: true, findings: [] });
});
