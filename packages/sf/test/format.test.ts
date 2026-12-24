import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const factory = (v?: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-fmt-'));
  fs.writeFileSync(path.join(d, 'config.yml'), '');
  fs.mkdirSync(path.join(d, 'projects'));
  if (v !== undefined) fs.writeFileSync(path.join(d, '.factory-version'), v);
  return d;
};
const sh = (file: string, d: string, ...args: string[]) =>
  spawnSync(process.execPath, [path.join(src, file), ...args], {
    env: { ...process.env, FACTORY_CONTROL: d },
    encoding: 'utf8',
  });

test('run and view refuse a newer factory format', () => {
  for (const [file, arg] of [
    ['dispatch.ts', 'run'],
    ['view.ts', 'json'],
  ] as const) {
    const r = sh(file, factory('99\n'), arg);
    assert.equal(r.status, 1, file);
    assert.match(r.stderr, /version 99/);
    assert.match(r.stderr, /update the plugin/);
  }
});

test('run refuses an unversioned factory and names migrate', () => {
  const r = sh('dispatch.ts', factory(), 'run');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /version 0.*\/sf:factory:migrate/);
});

test('status stays usable on an unsupported format', () => {
  const r = sh('dispatch.ts', factory('99\n'), 'status');
  assert.equal(r.status, 0);
});

test('a current factory is not refused', () => {
  const r = sh('dispatch.ts', factory('1\n'), 'dry-run');
  assert.equal(r.status, 0, r.stderr);
});

test('migrate upgrades an unversioned factory through the CLI; dry-run writes nothing', () => {
  const d = factory();
  const dry = sh('dispatch.ts', d, 'migrate', '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /would migrate/);
  assert.equal(fs.existsSync(path.join(d, '.factory-version')), false);
  const r = sh('dispatch.ts', d, 'migrate');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(d, '.factory-version'), 'utf8'), '1\n');
  assert.match(sh('dispatch.ts', d, 'migrate').stdout, /up to date/);
});
