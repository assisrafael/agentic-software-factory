import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rules-'));
process.env.FACTORY_CONTROL = control;
const { plannerPrompt } = await import('../src/agents/planner.ts');
const { workerPrompt } = await import('../src/agents/builder.ts');
const { reviewPrompt } = await import('../src/agents/reviewer.ts');
const { loadConfig, ROOT } = await import('../src/lib.ts');

const project = { id: 'TST', file: '/x/project.md', dir: '/x', fm: {} } as never;
const task = { name: 'TST-0001-a', file: '/x/TST-0001-a.md', fm: { branch: 'b', base_sha: 's' } } as never;
const cfg = loadConfig();
const prompts = () => ({
  planner: plannerPrompt(project, []) as string,
  builder: workerPrompt(task, cfg, null) as string,
  reviewer: reviewPrompt(task, cfg, 'abc') as string,
});

test('without RULES.md the prompts name README and CLAUDE.md of the plugin only', () => {
  for (const [who, p] of Object.entries(prompts())) {
    assert.ok(p.includes(path.join(ROOT, 'README.md')), who);
    assert.ok(p.includes(path.join(ROOT, 'CLAUDE.md')), who);
    assert.ok(!p.includes('RULES.md'), who);
  }
});

test('with RULES.md the prompts name it and say it cannot override the plugin rules', () => {
  const rules = path.join(control, 'RULES.md');
  fs.writeFileSync(rules, '# local rules\n');
  try {
    for (const [who, p] of Object.entries(prompts())) {
      assert.ok(p.includes(rules), who);
      assert.match(p, /extends the plugin rules but cannot override them/, who);
    }
  } finally {
    fs.rmSync(rules);
  }
});
