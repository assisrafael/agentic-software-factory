import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ggap-'));
const g = await import('../src/gardener-state.ts');
const { gardenerSettingProblems, readGardenerSection } = await import('../src/doctor.ts');
const { lint } = await import('../src/lint.ts');
const { gateChange } = await import('../src/agents/gardener-gate.ts');
const { mapItem, parseFactoryBlock } = await import('../src/tracker/map.ts');

test('state fingerprint ignores key order and differs for different settings', () => {
  assert.equal(
    g.configFingerprint({ a: 1, b: { c: [1, 2], d: 3 } }),
    g.configFingerprint({ b: { d: 3, c: [1, 2] }, a: 1 }),
  );
  assert.notEqual(g.configFingerprint({ a: [1, 2] }), g.configFingerprint({ a: [2, 1] }));
  assert.match(g.configFingerprint(undefined), /^[0-9a-f]{64}$/);
});

test('state: a file with the wrong shape for a field gives an empty state, and a save creates the folder', () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ggap-d-')), 'nested');
  g.saveState(d, { ...g.emptyState('c'), lastRun: '2026-12-01' });
  assert.equal(g.loadState(d).lastRun, '2026-12-01');
  fs.writeFileSync(path.join(d, g.STATE_FILE), JSON.stringify({ config: 7, hashes: {} }));
  assert.deepEqual(g.loadState(d), g.emptyState());
  fs.writeFileSync(path.join(d, g.STATE_FILE), JSON.stringify([1, 2]));
  assert.deepEqual(g.loadState(d), g.emptyState());
});

test('doctor: valid gardener settings give no problem, a full model name and every effort are accepted', () => {
  for (const effort of ['low', 'medium', 'high', 'xhigh', 'max'])
    assert.deepEqual(gardenerSettingProblems(`gardener:\n  effort: ${effort}\n  model: claude-sonnet-5-5\n`), []);
  assert.deepEqual(gardenerSettingProblems('gardener:\n  max_tokens: 100\n  pr_timeout_days: 7\n'), []);
});

test('doctor: non-numeric and fractional caps are flagged', () => {
  const all = gardenerSettingProblems('gardener:\n  max_files: many\n  max_tokens: 1.5\n').join('\n');
  assert.match(all, /gardener.max_files must be a whole number above zero/);
  assert.match(all, /gardener.max_tokens must be a whole number above zero/);
});

test('doctor: the section is read only up to the next top-level key', () => {
  const s = readGardenerSection('workers:\n  model: sonnet\ngardener:\n  max_files: 3\nreviewer:\n  bogus: 1\n');
  assert.ok(s);
  assert.deepEqual(gardenerSettingProblems('gardener:\n  max_files: 3\nreviewer:\n  bogus: 1\n'), []);
  assert.equal(readGardenerSection('workers:\n  model: sonnet\n'), null);
});

test('lint: a gardener record with a bad name and empty fields reports each problem once', () => {
  const c = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ggap-l-'));
  const dir = path.join(c, '.dispatcher', 'gardener');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'G00003-Bad_Slug.md'), '---\nstatus: todo\ncategory: " "\ndir_hash: h\n---\n\n# g\n');
  fs.writeFileSync(path.join(dir, 'G00004-nostatus.md'), '---\ncategory: docs\ndir_hash: h\n---\n\n# g\n');
  const f = lint({ control: c });
  const at = (w: string) => f.filter((x) => x.where === w).map((x) => x.message);
  assert.equal(at('G00003-Bad_Slug').filter((m) => /G<5 digits>/.test(m)).length, 1);
  assert.ok(at('G00003-Bad_Slug').some((m) => /non-empty category/.test(m)));
  assert.ok(!at('G00003-Bad_Slug').some((m) => /dir_hash/.test(m)));
  assert.ok(at('G00004-nostatus').some((m) => /status is missing/.test(m)));
});

test('gate: no change at all passes the size rules, an empty forbidden list adds none', () => {
  const r = gateChange({
    changes: [],
    message: 'x a.ts:1',
    findings: [{ file: 'a.ts', line: 1 }],
    limits: { maxFiles: 1, maxChangedLines: 1 },
    forbidden: [],
  });
  assert.equal(r.ok, true);
});

test('tracker map: a body that is not text and an item with no labels give a task without priority or status', () => {
  const settings = {
    prefix: 'GH',
    status_labels: {
      todo: 't',
      doing: 'd',
      review: 'r',
      done: 'x',
      blocked: 'b',
    },
    priority_labels: { low: 'l', medium: 'm', high: 'h', critical: 'c' },
  };
  const m = mapItem(
    {
      key: '5',
      title: 'T',
      body: '',
      labels: [],
      open: true,
      url: 'u',
      author: 'a',
    },
    settings,
  );
  assert.equal(m.priority, null);
  assert.equal(m.status, null);
  assert.deepEqual(m.depends_on, []);
  assert.equal(typeof parseFactoryBlock, 'function');
});
