import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nestHeadings, parseSummary } from '../src/pr-summary.ts';
import { runAgentCli } from '../src/agent-cli.ts';
import { prText } from '../src/agents/publish.ts';
import { readTask } from '../src/lib.ts';

const GOOD = '## What changed\n- a\n\n## How it was checked\n- pnpm test: green\n';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prsum-'));
const journal = path.join(dir, 'j.jsonl');
const env = (repo: boolean) => ({
  FACTORY_TASK: 'T-1',
  FACTORY_ROLE: 'builder',
  FACTORY_RUN: 'r1',
  FACTORY_JOURNAL: journal,
  ...(repo ? { FACTORY_PR_SUMMARY: '1' } : {}),
});
const cli = (summary: string, repo = true) =>
  runAgentCli(['builder', 'result', '--summary', '-'], { env: env(repo), stdin: () => summary });

test('a correct summary is accepted, a rework report too', () => {
  assert.equal(cli(GOOD).code, 0);
  assert.equal(cli(`${GOOD}\n## Notes for the reviewer\nlook at x\n`).code, 0);
  assert.equal(cli('## What changed\n- fixed a.ts:1 fixed: ok\n\n## How it was checked\n- not run: nothing\n').code, 0);
});

test('a missing section, unknown heading, leading text or wrong order is refused with the format', () => {
  for (const bad of [
    '## What changed\n- a\n',
    '## How it was checked\n- b\n',
    `${GOOD}\n## Extra\nx\n`,
    `intro\n${GOOD}`,
    '## How it was checked\nb\n\n## What changed\na\n',
    '## What changed\n\n## How it was checked\nb\n',
    'free text',
  ]) {
    const r = cli(bad);
    assert.equal(r.code, 2, bad);
    assert.match(r.out, /## What changed.*## How it was checked.*Notes for the reviewer/s);
  }
  assert.ok('error' in parseSummary('x'));
});

test('a task without a repo keeps a free-form summary', () => {
  assert.equal(cli('just text', false).code, 0);
});

test('the PR body has the six sections in order, a task line without a path, and is redacted', () => {
  const file = path.join(dir, 'MUX-0014-some-task.md');
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${dir}\n---\n\n# My title\n\n## Goal\nDo the thing.\n\n## Log\n\n- 2026-01-01 10:00 assumption: it is fine\n\n## Result\n\n${nestHeadings(GOOD)}\n### Notes for the reviewer\ntoken ghp_abcdefghijklmnopqrstuvwxyz0123456789\n`,
  );
  const { body } = prText(readTask(file) as any, dir);
  const heads = body.match(/^## .*$/gm);
  assert.deepEqual(heads, [
    '## Goal',
    '## What changed',
    '## How it was checked',
    '## Notes for the reviewer',
    '## Assumptions',
    '## Task',
  ]);
  assert.match(body, /Do the thing\./);
  assert.match(body, /MUX-0014: My title$/);
  assert.doesNotMatch(body, /ghp_abc|\.md|Task file/);
  // no notes and no assumptions: those sections are left out
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${dir}\n---\n\n# T\n\n## Goal\ng\n\n## Result\n\n${nestHeadings(GOOD)}`,
  );
  assert.deepEqual(prText(readTask(file) as any, dir).body.match(/^## .*$/gm), [
    '## Goal',
    '## What changed',
    '## How it was checked',
    '## Task',
  ]);
});
