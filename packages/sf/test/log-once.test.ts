import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-logonce-'));
process.env.FACTORY_CONTROL = control;
const { appendLog, appendLogOnce } = await import('../src/lib.ts');

const logLines = (f: string): string[] =>
  fs
    .readFileSync(f, 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('- '));

test('appendLogOnce writes a repeated message once; a different message or an intervening line writes again', () => {
  const f = path.join(control, 'T.md');
  fs.writeFileSync(f, '---\nstatus: review\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n\n## Result\n\nx\n');
  for (let i = 0; i < 3; i++) appendLogOnce(f, 'PR pass failed: boom');
  assert.equal(logLines(f).filter((l) => l.endsWith(' PR pass failed: boom')).length, 1);
  appendLogOnce(f, 'PR pass failed: other');
  appendLogOnce(f, 'PR pass failed: other');
  assert.equal(logLines(f).length, 3);
  appendLog(f, 'something else');
  appendLogOnce(f, 'PR pass failed: other');
  assert.equal(logLines(f).length, 5);
  assert.match(fs.readFileSync(f, 'utf8'), /## Result\n\nx\n/);
});
