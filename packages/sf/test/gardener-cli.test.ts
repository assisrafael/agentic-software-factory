// The gardener's CLI (sf-gardener): its verbs, its refusals and its rules file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gc-'));
process.env.FACTORY_CONTROL = control;
const { runAgentCli } = await import('../src/agent-cli.ts');
const { rulesLines } = await import('../src/agents/rules.ts');
const { ROLE_VERBS } = await import('../src/journal.ts');

const journal = path.join(control, 'g.jsonl');
const run = (argv: string[], role = 'gardener') =>
  runAgentCli(['gardener', ...argv], {
    env: { FACTORY_TASK: 'T-1', FACTORY_ROLE: role, FACTORY_RUN: 'g1', FACTORY_JOURNAL: journal },
    stdin: () => 'from stdin',
  });
const entries = () =>
  fs
    .readFileSync(journal, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));

test('the gardener accepts log, assumption, decision, result and blocked and writes them to the journal', () => {
  assert.deepEqual(ROLE_VERBS.gardener, ['log', 'assumption', 'decision', 'result', 'blocked']);
  for (const argv of [
    ['log', 'scanning'],
    ['assumption', 'a thing'],
    ['decision', 'chose x'],
    ['result', '--summary', '-'],
    ['blocked', '--reason', 'needs a design choice'],
  ])
    assert.equal(run(argv).code, 0, argv.join(' '));
  const e = entries();
  assert.deepEqual(
    e.map((x) => x.type),
    ['log', 'assumption', 'decision', 'result', 'blocked'],
  );
  assert.ok(e.every((x) => x.role === 'gardener' && x.run === 'g1'));
  assert.equal(e[3].summary, 'from stdin');
});

test('the gardener cannot use the verbs of other roles', () => {
  for (const verb of ['finding', 'validate', 'verdict']) assert.equal(run([verb, '--text', 'x']).code, 2, verb);
});

test('a gardener CLI run by another role, or outside the dispatcher, is refused', () => {
  assert.equal(run(['log', 'x'], 'builder').code, 2);
  const r = runAgentCli(['gardener', 'log', 'x'], { env: {}, stdin: () => '' });
  assert.equal(r.code, 2);
});

test('the gardener rules file exists, is named in the prompt and states the mandate', () => {
  const lines = rulesLines('gardener', control).join('\n');
  assert.match(lines, /rules[\\/]gardener\.md/);
  const file = new URL('../rules/gardener.md', import.meta.url);
  const text = fs.readFileSync(file, 'utf8');
  for (const w of [/finding/i, /Never touch/, /at most \d+ files/, /sf-gardener/]) assert.match(text, w);
});
