import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
  for (const s of ['Task file format', 'Statuses', 'Estimate']) assert.ok(rules.includes(`## ${s}`), `missing ${s}`);
});

// ---- Hand-written pages ----

const handWritten = ['index.md', 'tutorial.md', 'guides/index.md', 'concepts/index.md'].concat(
  readdirSync(join(docs, 'guides'))
    .filter((f) => f.endsWith('.md') && f !== 'index.md')
    .map((f) => `guides/${f}`),
);
const stripCode = (md: string) => md.replace(/^```[\s\S]*?^```/gm, '');
const slug = (h: string) =>
  h
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .replace(/ /g, '-');
const anchors = (md: string) => new Set([...stripCode(md).matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1])));

test('every slash command in the hand-written pages is a real command', () => {
  const names = new Set(commandNames(join(sf, 'commands'), []));
  let seen = 0;
  for (const f of handWritten) {
    for (const m of page(f).matchAll(/\/(sf:[a-z][a-z:-]*)/g)) {
      seen++;
      assert.ok(names.has(m[1]), `${f}: /${m[1]} is not a command`);
    }
  }
  assert.ok(seen > 10);
});

test('every setting named in the hand-written pages is in the config template', () => {
  const keys = new Set(configKeys(readFileSync(join(sf, 'config.example.yml'), 'utf8')));
  const sections = new Set([...keys].map((k) => k.split('.')[0]));
  let seen = 0;
  for (const f of handWritten) {
    const md = stripCode(page(f));
    for (const m of md.matchAll(/`([a-z_]+)\.([a-z_]+)`/g)) {
      if (!sections.has(m[1])) continue;
      seen++;
      assert.ok(keys.has(`${m[1]}.${m[2]}`), `${f}: unknown setting ${m[1]}.${m[2]}`);
    }
    for (const m of md.matchAll(/`([a-z_]+):` group/g)) assert.ok(sections.has(m[1]), `${f}: unknown group ${m[1]}`);
  }
  assert.ok(seen > 10);
});

test('internal links and images in the hand-written pages resolve', () => {
  let seen = 0;
  for (const f of handWritten) {
    const md = stripCode(page(f));
    for (const m of md.matchAll(/!?\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(target)) continue;
      seen++;
      const [path, hash] = target.split('#');
      let file: string;
      if (path === '') file = f;
      else if (m[0].startsWith('!')) file = `public${path}`;
      else {
        const p = path.replace(/^\//, '').replace(/\/$/, '');
        file =
          [`${p}.md`, `${p}/index.md`, p === '' ? 'index.md' : ''].find((c) => c && existsSync(join(docs, c))) ?? '';
        assert.ok(file, `${f}: link ${target} has no page`);
      }
      assert.ok(existsSync(join(docs, file)), `${f}: ${target} does not exist`);
      if (hash && !m[0].startsWith('!'))
        assert.ok(anchors(page(file)).has(hash), `${f}: no heading for #${hash} in ${file}`);
    }
  }
  assert.ok(seen > 10);
});

test('no hand-written page copies a paragraph of the plugin README', () => {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const paras = stripCode(readFileSync(join(sf, 'README.md'), 'utf8'))
    .split(/\n\s*\n/)
    .map(norm)
    .filter((p) => p.length >= 80 && !p.startsWith('#') && !p.startsWith('|'));
  assert.ok(paras.length > 10);
  for (const f of handWritten) {
    const text = norm(page(f));
    for (const p of paras) assert.ok(!text.includes(p), `${f} copies README paragraph: ${p.slice(0, 60)}…`);
  }
});

test('the five navigation sections exist', () => {
  const config = readFileSync(join(docs, '.vitepress', 'config.mjs'), 'utf8');
  const nav = config.slice(config.indexOf('nav:'), config.indexOf('sidebar:'));
  const side = config.slice(config.indexOf('sidebar:'));
  const sections = ['Tutorial', 'How-to guides', 'Concepts', 'Reference'];
  for (const s of sections) {
    assert.ok(nav.includes(`text: '${s}'`), `nav lacks ${s}`);
    assert.ok(side.includes(`text: '${s}'`), `sidebar lacks ${s}`);
  }
  for (const p of ['tutorial.md', 'guides/index.md', 'concepts/index.md', 'index.md'])
    assert.ok(existsSync(join(docs, p)), p);
  for (const p of ['commands.md', 'config.md']) assert.ok(existsSync(join(docs, p)), p);
});
