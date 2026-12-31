import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, hostForRemote } from '../src/config/index.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-forge-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const load = (text: string) => {
  const file = path.join(dir, 'config.yml');
  fs.writeFileSync(file, text);
  return loadConfig(file);
};

test('forge.forgejo: the hosts as the example file writes them are read', () => {
  const example = fs.readFileSync(path.resolve(import.meta.dirname, '../../sf/config.example.yml'), 'utf8');
  const line = example.split('\n').find((l) => l.startsWith('#     "http'));
  assert.ok(line);
  const cfg = load(`forge:\n  forgejo:\n${line.slice(1)}\n    "http://10.0.0.1:3000/":   # no web address\n`);
  assert.deepEqual(cfg.forge.forgejo, {
    'http://forgejo.lan:3000': 'http://forgejo.example.org:3000',
    'http://10.0.0.1:3000': 'http://10.0.0.1:3000',
  });
  assert.deepEqual(cfg.warnings, []);
});

test('forge.forgejo: none declared gives no warning', () => {
  for (const text of ['', 'forge:\n  forgejo:\n', 'forge:\n  forgejo: {}\n']) {
    const cfg = load(text);
    assert.deepEqual(cfg.forge.forgejo, {});
    assert.deepEqual(cfg.warnings ?? [], []);
  }
});

test('forge.forgejo: a wrong entry is warned about and ignored, the rest is kept', () => {
  const good = '    "http://ok:3000":\n';
  for (const wrong of [
    '    "forgejo.lan:3000":\n',
    '    "ssh://git@forgejo.lan":\n',
    '    "http://u:hunter2pass@forgejo.lan":\n',
    '    "http://a:1": not an address\n',
    '    "http://a:1": http://ok:3000\n',
    '    http://a:1: http://b:2\n',
    '    - api_url: http://a:1\n',
    '  gitlab: x\n',
  ]) {
    const cfg = load(`forge:\n  forgejo:\n${good}${wrong}`);
    assert.deepEqual(cfg.forge.forgejo, { 'http://ok:3000': 'http://ok:3000' }, wrong);
    assert.equal(cfg.warnings?.length, 1, wrong);
    assert.ok(!cfg.warnings?.[0]?.includes('hunter2pass'));
  }
  const scalar = load('forge:\n  forgejo: http://a:1\n');
  assert.deepEqual(scalar.forge.forgejo, {});
  assert.equal(scalar.warnings?.length, 1);
});

test('hostForRemote: scheme, host, port and sub-path must match either address', () => {
  const hosts = {
    'http://10.0.0.1:3000': 'https://git.example.org',
    'https://example.org/forge': 'https://example.org/forge',
  };
  for (const remote of [
    'http://10.0.0.1:3000/o/r.git',
    'http://me@10.0.0.1:3000/o/r',
    'https://git.example.org:443/o/r.git',
    'https://example.org/forge/o/r.git',
  ])
    assert.ok(hostForRemote(remote, hosts), remote);
  for (const remote of [
    'https://10.0.0.1:3000/o/r.git',
    'http://10.0.0.1:3001/o/r.git',
    'https://github.com/o/r.git',
    'git@git.example.org:o/r.git',
    'ssh://git@git.example.org/o/r.git',
    'https://git.example.org.evil.test/o/r.git',
    'https://example.org/forgery/o/r.git',
    '/srv/repos/r',
  ])
    assert.equal(hostForRemote(remote, hosts), null, remote);
});
