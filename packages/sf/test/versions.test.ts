import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkVersions } from './version-check.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const json = (rel: string) => JSON.parse(read(rel));

const manifests = [
  'package.json',
  ...fs
    .readdirSync(path.join(root, 'packages'))
    .filter((d) => fs.existsSync(path.join(root, 'packages', d, 'package.json')))
    .sort()
    .map((d) => `packages/${d}/package.json`),
  'packages/sf/.claude-plugin/plugin.json',
];

test('repo: every version field agrees and CHANGELOG.md has its section', () => {
  const versions = Object.fromEntries(manifests.map((f) => [f, json(f).version as string]));
  assert.deepEqual(checkVersions({ versions, changelog: read('CHANGELOG.md') }), []);
});

test('repo: engines.node is the same in the root and the sf and core packages', () => {
  const engines = ['package.json', 'packages/sf/package.json', 'packages/core/package.json'].map(
    (f) => json(f).engines?.node,
  );
  assert.ok(engines[0], 'root package.json declares engines.node');
  assert.deepEqual(new Set(engines), new Set([engines[0]]));
});

test('checker: passes when all agree and the changelog has the section', () => {
  const versions = { a: '1.2.3', b: '1.2.3' };
  assert.deepEqual(checkVersions({ versions, changelog: '# Changelog\n\n## 1.2.3 (unreleased)\n' }), []);
});

test('checker: fails when one file differs', () => {
  const problems = checkVersions({
    versions: { a: '1.2.3', b: '1.2.4', c: '1.2.3' },
    changelog: '## 1.2.3\n',
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /^b has version 1\.2\.4/);
});

test('checker: fails when the changelog has no section for the version', () => {
  const problems = checkVersions({ versions: { a: '1.2.3' }, changelog: '## 1.2.30\n## 0.1.2.3\n' });
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /no "## 1\.2\.3" section/);
});
