import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
// @ts-expect-error plain .mjs module without types
import { checkSite } from '../scripts/check-links.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'check-links.mjs');

function site(pages: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'check-links-'));
  for (const [name, html] of Object.entries(pages)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), `<html><body>${html}</body></html>`);
  }
  return dir;
}

const valid = {
  'index.html': '<a href="/docs/concepts">c</a> <a href="/docs/concepts#rules">r</a> <a href="guide/">g</a>',
  'concepts.html': '<h2 id="rules">Rules</h2><a href="/docs/">home</a> <a href="#rules">self</a>',
  'guide/index.html': '<a href="../concepts.html#rules">up</a><a href="/docs/guide">self</a>',
};

test('a site with all links valid has no broken links', () => {
  const dir = site(valid);
  try {
    assert.deepEqual(checkSite(dir, { base: '/docs/' }), []);
    const r = spawnSync('node', [script, dir, '--base', '/docs/'], { encoding: 'utf8' });
    assert.equal(r.status, 0);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('a missing page is reported with its source page', () => {
  const dir = site({ ...valid, 'extra.html': '<a href="/docs/nope">x</a>' });
  try {
    assert.deepEqual(
      checkSite(dir, { base: '/docs/' }).map((b: { page: string; link: string }) => [b.page, b.link]),
      [['extra.html', '/docs/nope']],
    );
    const r = spawnSync('node', [script, dir, '--base', '/docs/'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /extra\.html: \/docs\/nope/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('a missing anchor is reported, and both problems together', () => {
  const dir = site({
    ...valid,
    'a.html': '<a href="/docs/concepts#missing">x</a><a href="#nowhere">y</a><a href="/docs/gone#z">z</a>',
  });
  try {
    const got = checkSite(dir, { base: '/docs/' }).map((b: { page: string; link: string }) => [b.page, b.link]);
    assert.deepEqual(got, [
      ['a.html', '/docs/concepts#missing'],
      ['a.html', '#nowhere'],
      ['a.html', '/docs/gone#z'],
    ]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('query strings and trailing slashes resolve; external links are ignored', () => {
  const dir = site({
    'index.html':
      '<a href="/concepts?x=1">q</a><a href="/concepts/?x=1#rules">q2</a><a href="/guide/">s</a><a href="/guide">ns</a>' +
      '<a href="https://example.com/missing">e</a><a href="http://x.test/a#b">e2</a><a href="mailto:a@b.c">m</a><a href="//cdn.test/x">p</a>',
    'concepts.html': '<h2 id="rules">R</h2>',
    'guide/index.html': '<p>g</p>',
  });
  try {
    assert.deepEqual(checkSite(dir), []);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
