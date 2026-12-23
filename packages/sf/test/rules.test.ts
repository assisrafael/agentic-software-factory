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
const { rulesLines, RULE_ROLES } = await import('../src/agents/rules.ts');
const { ROLE_REGISTRY } = await import('../src/journal.ts');
const { loadConfig, ROOT } = await import('../src/lib.ts');

const project = { id: 'TST', file: '/x/project.md', dir: '/x', fm: {} } as never;
const task = { name: 'TST-0001-a', file: '/x/TST-0001-a.md', fm: { branch: 'b', base_sha: 's' } } as never;
const cfg = loadConfig();
const prompts = () => ({
  planner: plannerPrompt(project, []) as string,
  builder: workerPrompt(task, cfg, null) as string,
  reviewer: reviewPrompt(task, cfg, 'abc') as string,
});
const rule = (n: string) => fs.readFileSync(path.join(ROOT, 'rules', `${n}.md`), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

test('prompts name common.md, the role file and CLAUDE.md, not the README', () => {
  for (const [who, p] of Object.entries(prompts())) {
    assert.ok(p.includes(path.join(ROOT, 'rules', 'common.md')), who);
    assert.ok(p.includes(path.join(ROOT, 'rules', `${who}.md`)), who);
    assert.ok(p.includes(path.join(ROOT, 'CLAUDE.md')), who);
    assert.ok(!p.includes(path.join(ROOT, 'README.md')), who);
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

test('every role has a rules file that rulesLines names', () => {
  for (const role of RULE_ROLES) {
    assert.ok(fs.existsSync(path.join(ROOT, 'rules', `${role}.md`)), role);
    assert.ok(
      rulesLines(role)
        .join('\n')
        .includes(path.join(ROOT, 'rules', `${role}.md`)),
      role,
    );
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'rules', 'common.md')));
});

test('a role file mentions the verbs of its role', () => {
  for (const role of ['builder', 'reviewer', 'resolver', 'planner'] as const) {
    const { journal, direct } = ROLE_REGISTRY[role];
    for (const verb of [...journal, ...direct]) {
      assert.ok(rule(role).includes(verb), `${role}.md lacks ${verb}`);
    }
  }
});

test('the files keep the rules the README used to demand', () => {
  assert.match(rule('common'), /task file is not yours to edit/);
  assert.match(rule('common'), /Never push to or merge into a default branch/);
  assert.match(rule('common'), /merge into a default branch or a task's base branch/);
  assert.match(rule('builder'), /redacted/);
  assert.match(rule('reviewer'), /read-only/);
  assert.match(rule('resolver'), /git merge --abort/);
});

test('every rules/*.md link in the README resolves', () => {
  const links = [...readme.matchAll(/\]\((rules\/[^)#]+\.md)\)/g)].map((m) => m[1]);
  for (const f of ['common', ...RULE_ROLES]) assert.ok(links.includes(`rules/${f}.md`), `README does not link ${f}`);
  for (const l of links) assert.ok(fs.existsSync(path.join(ROOT, l)), l);
});

test('the README holds no second copy of a rule', () => {
  const markers = [
    'Do not rely on memory from other sessions',
    'Do not use the `asf` plugin or its skills and agents here',
    'you only commit: never push, never open the pull request',
    'Never take one side unless the other is obsolete',
    'Report only with `sf-reviewer`',
    'A wrong or empty guess costs little',
    'Never change code, commit, stash, reset, checkout, merge',
    'Quote failing command output in the finding',
  ];
  for (const m of markers) {
    const inRules = ['common', ...RULE_ROLES].some((f) => rule(f).toLowerCase().includes(m.toLowerCase()));
    assert.ok(inRules, `marker not in any rules file: ${m}`);
    assert.ok(!readme.toLowerCase().includes(m.toLowerCase()), `README repeats: ${m}`);
  }
});

test('the auditor rules and each lens exist and the auditor prompt lines load them', async () => {
  const { auditorRulesLines, AUDIT_LENSES } = await import('../src/agents/rules.ts');
  assert.ok(fs.existsSync(path.join(ROOT, 'rules', 'auditor.md')));
  for (const lens of AUDIT_LENSES) {
    const file = path.join(ROOT, 'rules', 'lenses', `${lens}.md`);
    assert.ok(fs.existsSync(file), lens);
    const text = auditorRulesLines(lens).join('\n');
    assert.ok(text.includes(file), lens);
    assert.ok(text.includes(path.join(ROOT, 'rules', 'auditor.md')), lens);
    assert.ok(text.includes(path.join(ROOT, 'rules', 'common.md')), lens);
  }
  assert.match(rule('auditor'), /read-only/);
  assert.match(rule('lenses/security'), /Injection/);
});

test('an unknown lens is refused with a clear reason', async () => {
  const { auditorRulesLines, unknownLensReason } = await import('../src/agents/rules.ts');
  assert.equal(unknownLensReason('security'), null);
  assert.match(unknownLensReason('performance') as string, /unknown audit lens "performance".*security/);
  assert.throws(() => auditorRulesLines('performance'), /unknown audit lens "performance"/);
  assert.throws(() => auditorRulesLines('../x'), /unknown audit lens/);
});

test('the architecture and devops lenses are registered, have a rules file and load into the auditor prompt', async () => {
  const { AUDIT_LENSES, auditorRulesLines, unknownLensReason } = await import('../src/agents/rules.ts');
  for (const lens of ['architecture', 'devops']) {
    assert.ok(AUDIT_LENSES.includes(lens as never), lens);
    assert.ok(fs.existsSync(path.join(ROOT, 'rules', 'lenses', `${lens}.md`)), lens);
    assert.equal(unknownLensReason(lens), null);
    assert.ok(
      auditorRulesLines(lens)
        .join('\n')
        .includes(path.join(ROOT, 'rules', 'lenses', `${lens}.md`)),
    );
  }
});

test('the command-runner rule is not in the rules sent to every agent, only in the repo root CLAUDE.md', () => {
  const re = /execFileSync|spawnSync|blocking call|blocking command|one runner/;
  const files = [
    ...['common', 'builder', 'reviewer', 'planner', 'resolver'].map((n) => path.join(ROOT, 'rules', `${n}.md`)),
    path.join(ROOT, 'CLAUDE.md'),
  ];
  for (const f of files) if (fs.existsSync(f)) assert.ok(!re.test(fs.readFileSync(f, 'utf8')), f);
  for (const p of Object.values(prompts())) assert.ok(!re.test(p) && !p.includes('run()'));
  const root = fs.readFileSync(path.join(ROOT, '..', '..', 'CLAUDE.md'), 'utf8');
  assert.match(root, /run\(\)/);
  assert.match(root, /execFileSync/);
  assert.match(root, /must-fix/);
  assert.equal(root.match(/one command runner/gi)?.length, 1);
});
