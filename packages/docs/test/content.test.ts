import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const docs = join(import.meta.dirname, '..');
const sf = join(docs, '..', 'sf');

execFileSync('node', [join(docs, 'scripts', 'generate.mjs')]);
const page = (name: string) => readFileSync(join(docs, name), 'utf8');

function commandNames(dir: string, prefix: string[]): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? commandNames(join(dir, e.name), [...prefix, e.name])
      : e.name.endsWith('.md')
        ? [['sf', ...prefix, e.name.slice(0, -3)].join(':')]
        : [],
  );
}

// Dotted paths of every key in config.example.yml (two-level: section.key).
function configKeys(yml: string): string[] {
  const keys: string[] = [];
  let section = '';
  for (const line of yml.split('\n')) {
    const top = /^([a-z_]+):\s*(#.*)?$/.exec(line);
    if (top) section = top[1];
    const key = /^ {2}([a-z_]+):/.exec(line);
    if (key && section) keys.push(`${section}.${key[1]}`);
  }
  return keys;
}

test('every command appears on the commands page', () => {
  const names = commandNames(join(sf, 'commands'), []);
  assert.ok(names.length > 0);
  const commands = page('commands.md');
  for (const n of names) assert.ok(commands.includes(`/${n}\``), `missing /${n}`);
});

test('every config key appears on the config page', () => {
  const yml = readFileSync(join(sf, 'config.example.yml'), 'utf8');
  const keys = configKeys(yml);
  assert.ok(keys.length > 20);
  const config = page('config.md');
  for (const k of keys) {
    const [section, key] = k.split('.');
    assert.ok(new RegExp(`^${section}:`, 'm').test(config) && config.includes(`  ${key}:`), `missing ${k}`);
  }
});

test('the rules reference is generated under concepts with its sections', () => {
  const rules = page('concepts/rules.md');
  for (const s of ['Task file format', 'Statuses']) assert.ok(rules.includes(`## ${s}`), `missing ${s}`);
});
