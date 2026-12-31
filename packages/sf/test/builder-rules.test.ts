// Each builder rule is stated once, and none was lost when the prompt was cut down to the facts of a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '@software-factory/core';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'builder-rules-'));
const { workerPrompt } = await import('../src/agents/builder.ts');

const read = (name: string): string => fs.readFileSync(new URL(`../rules/${name}.md`, import.meta.url), 'utf8');
const prompt = workerPrompt(
  {
    name: 'T-1',
    file: '/tasks/T-1.md',
    resuming: true,
    fm: { repo: '.', branch: 'task/T-1', base_sha: 'abc123', rework_round: 1, rework_reason: 'human' },
  } as any,
  loadConfig(path.join(os.tmpdir(), 'no-such-config.yml')),
  '/wt',
);
const homes: Record<string, string> = { common: read('common'), builder: read('builder'), prompt };

// every rule of the old prompt, and its one home now
const moved: [string, keyof typeof homes, RegExp][] = [
  ['the task file is not yours to edit', 'common', /task file is not yours to edit/],
  ['a direct edit is reverted', 'common', /reverts a direct edit/],
  ["report only through the role's command", 'common', /Report only through your role's CLI/],
  ['never merge into the base branch', 'common', /merge into a default branch or a task's base branch/],
  ['do not use the asf plugin', 'common', /Do not use the `asf` plugin/],
  ['do not write memories', 'common', /Do not write memories:/],
  ['leave the monorepo copy of the task file', 'builder', /copy of the task file a monorepo worktree holds/],
  ['no worktree changes or branch switches', 'builder', /Create or remove worktrees, or switch branches/],
  ['never touch the main checkout', 'builder', /Never touch the repo's main checkout/],
  ['commit with clear messages', 'builder', /Commit on the task branch with clear messages/],
  ['never push', 'builder', /never push, never open the pull request/],
  ['the engine publishes the branch', 'builder', /publishes the branch after you report/],
  ['merging the base into the task branch is allowed', 'builder', /INTO your own task branch/],
  ['report format', 'builder', /## What changed/],
  ['result is called last', 'builder', /on stdin, last/],
  ['fix must-fix findings, nits optional', 'builder', /must-fix findings with new commits/],
  ['do not revert earlier work', 'builder', /do not revert unrelated earlier work/],
  ['do not undo the base merge', 'builder', /do not undo the merge/],
  ['ci rework', 'builder', /`source: ci`/],
  ['human rework', 'builder', /`source: human`/],
  ['resumed task', 'builder', /continue from there instead of starting over/],
  ['task without a repo', 'builder', /Tasks without `repo:`/],
  ['record assumptions', 'builder', /`assumption: <text>`/],
  ['record decisions', 'builder', /`decision: <text>`/],
  ['blocked only when impossible', 'builder', /only when progress is impossible/],
];

test('every builder rule has exactly one home', () => {
  const all = Object.values(homes).join('\n');
  for (const [rule, home, re] of moved) {
    assert.match(homes[home] as string, re, rule);
    assert.equal(all.match(new RegExp(re, 'g'))?.length, 1, `stated once: ${rule}`);
  }
});

test("the prompt keeps the run's facts and names the report verbs", () => {
  for (const fact of ['/tasks/T-1.md', '/wt', 'task/T-1', 'abc123', 'main checkout is', 'resuming'])
    assert.ok(prompt.includes(fact), fact);
  assert.match(prompt, /rework round 1, source: human/);
  for (const verb of ['result', 'blocked', 'log', 'assumption', 'decision'])
    assert.ok(prompt.includes(`\`${verb}\``), verb);
});
