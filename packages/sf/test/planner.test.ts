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
