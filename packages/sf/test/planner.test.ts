import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-planner-'));
const { plannerPrompt } = await import('../src/agents/planner.ts');

const p = { id: 'TST', file: '/x/project.md', dir: '/x', fm: {} } as never;

test('prompt requires touches on tasks editing shared files and lists them', () => {
  const prompt: string = plannerPrompt(p, []);
  assert.match(prompt, /MUST list it in `touches`/);
  for (const f of ['package.json', 'lockfile', 'index files', 'app shell']) assert.ok(prompt.includes(f), f);
  assert.match(prompt, /Prefer splitting the work so independent tasks own separate files/);
});

test('prompt tells the planner to write human tasks for what agents cannot do', () => {
  const prompt: string = plannerPrompt(p, []);
  assert.match(prompt, /Human steps: a step only a person can do/);
  assert.match(prompt, /GitHub Pages/);
  assert.match(prompt, /`assignee: human`/);
  assert.match(prompt, /numbered instruction list/);
  assert.match(prompt, /`--check` command that exits 0/);
  assert.match(prompt, /gh api repos\/<owner>\/<repo>\/pages/);
  assert.match(prompt, /never give a human task a `repo`/);
  assert.match(prompt, /Do not invent human steps/);
});

test('planner prompt names the exact assumption and decision prefixes', () => {
  const p = plannerPrompt({ file: '/x/project.md', fm: {}, id: 'P', name: 'p' } as never, []) as string;
  assert.match(p, /sf-planner assumption/);
  assert.match(p, /assumption: <text>/);
  assert.match(p, /sf-planner decision/);
  assert.match(p, /decision: <text>/);
});
