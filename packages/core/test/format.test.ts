import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FORMAT_VERSION, formatProblem, readFormatVersion } from '../src/index.ts';

const factory = (v?: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-format-'));
  if (v !== undefined) fs.writeFileSync(path.join(d, '.factory-version'), v);
  return d;
};

test('a factory without a version file is version 0', () => {
  assert.equal(readFormatVersion(factory()), 0);
  assert.equal(readFormatVersion(factory('junk\n')), 0);
});

test('older version: refused, points at migrate', () => {
  const m = formatProblem(factory());
  assert.match(m!, /version 0/);
  assert.match(m!, new RegExp(`version ${FORMAT_VERSION}`));
  assert.match(m!, /\/sf:factory:migrate/);
});

test('current version is accepted', () => {
  assert.equal(formatProblem(factory(`${FORMAT_VERSION}\n`)), null);
});

test('newer version: refused, points at updating the plugin', () => {
  const m = formatProblem(factory('99\n'));
  assert.match(m!, /version 99/);
  assert.match(m!, /update the plugin/);
});
