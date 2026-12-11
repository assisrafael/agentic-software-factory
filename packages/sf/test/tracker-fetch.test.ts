import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-trk-'));
process.env.FACTORY_CONTROL = path.join(root, 'factory');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const bin = path.join(root, 'bin');
fs.mkdirSync(bin);
const ghLog = path.join(root, 'gh.log');
const mode = path.join(root, 'mode');
const issues = JSON.stringify([
  {
    number: 1,
    title: 'a',
    body: 'x',
    labels: [{ name: 'factory' }],
    state: 'open',
    html_url: 'u1',
    user: { login: 'alice' },
  },
  {
    number: 2,
    title: 'b',
    body: 'x',
    labels: [],
    state: 'open',
    html_url: 'u2',
    user: { login: 'mallory' },
  },
  {
    number: 3,
    title: 'pr',
    body: 'x',
    labels: [],
    state: 'open',
    html_url: 'u3',
    user: { login: 'alice' },
    pull_request: {},
  },
]);
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
echo "$@" >> ${ghLog}
M=$(cat ${mode})
case "$*" in
  *collaborators/alice/permission*) echo write; exit 0;;
  *collaborators/*) echo none; exit 0;;
esac
if [ "$M" = ratelimit ]; then echo "gh: API rate limit exceeded (HTTP 403)" >&2; exit 1; fi
case "$*" in
  *If-None-Match*) printf 'HTTP/2.0 304 Not Modified\\nEtag: "e1"\\n\\n'; echo "gh: HTTP 304" >&2; exit 1;;
esac
printf 'HTTP/2.0 200 OK\\nEtag: "e1"\\n\\n%s' '${issues}'
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { fetchLabelledIssues } = await import('../src/tracker/github-read.ts');
const { DEFAULTS } = await import('@software-factory/core');
const cfg = structuredClone(DEFAULTS) as any;
cfg.tracker.label = 'factory';
cfg.tracker.authors = 'collaborators';
const cacheFile = path.join(root, 'cache.json');
const lines: string[] = [];
const o = { cwd: root, cacheFile, log: (l: string) => lines.push(l) };

test('second fetch sends the saved ETag and reuses the cache; non-collaborator logged once; PRs dropped', async () => {
  fs.writeFileSync(mode, 'ok');
  const a = await fetchLabelledIssues(cfg, o);
  assert.deepEqual(
    a.items.map((i) => i.key),
    ['1'],
  );
  assert.equal(a.cached, false);
  const b = await fetchLabelledIssues(cfg, o);
  assert.equal(b.cached, true);
  assert.deepEqual(
    b.items.map((i) => i.key),
    ['1'],
  );
  const log = fs.readFileSync(ghLog, 'utf8');
  assert.match(log, /If-None-Match: "e1"/);
  assert.equal(lines.filter((l) => l.includes('mallory')).length, 1);
});

test('a rate-limit error returns nothing, logs, and keeps the cache', async () => {
  fs.writeFileSync(mode, 'ratelimit');
  const before = fs.readFileSync(cacheFile, 'utf8');
  const r = await fetchLabelledIssues(cfg, o);
  assert.equal(r.ok, false);
  assert.deepEqual(r.items, []);
  assert.ok(lines.some((l) => /fetch failed/.test(l)));
  assert.equal(fs.readFileSync(cacheFile, 'utf8'), before);
});
