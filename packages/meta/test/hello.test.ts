import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'hello.mjs');

test('built hello command prints a line', () => {
  const out = execFileSync(process.execPath, [dist], { encoding: 'utf8' });
  assert.equal(out, 'hello from @software-factory/meta\n');
});
