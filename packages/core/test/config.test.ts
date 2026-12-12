import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULTS, loadConfig, parseScalar, splitList, stripComment } from '../src/config/index.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'core-config-'));
const write = (text: string): string => {
  const f = path.join(tmp, `c${Math.random()}.yml`);
  fs.writeFileSync(f, text);
  return f;
};

test('parseScalar: types', () => {
  assert.equal(parseScalar('true'), true);
  assert.equal(parseScalar('false'), false);
  assert.equal(parseScalar('null'), null);
  assert.equal(parseScalar('~'), null);
  assert.equal(parseScalar(''), null);
  assert.equal(parseScalar('12'), 12);
  assert.equal(parseScalar('-1.5'), -1.5);
  assert.equal(parseScalar('task/'), 'task/');
  assert.equal(parseScalar('"a # b"'), 'a # b');
  assert.equal(parseScalar("'7'"), '7');
});

test('parseScalar and splitList: lists', () => {
  assert.deepEqual(parseScalar('[a, b, 3]'), ['a', 'b', 3]);
  assert.deepEqual(parseScalar('[]'), []);
  assert.deepEqual(parseScalar('["a, b", c]'), ['a, b', 'c']);
  assert.deepEqual(splitList("x, 'y,z'"), ['x', " 'y,z'"]);
});

test('stripComment: only unquoted, whitespace-preceded #', () => {
  assert.equal(stripComment('a: 1 # note'), 'a: 1 ');
  assert.equal(stripComment('# all'), '');
  assert.equal(stripComment('a: "x # y"'), 'a: "x # y"');
  assert.equal(stripComment('a: b#c'), 'a: b#c');
});

test('loadConfig: missing file gives defaults', () => {
  const cfg = loadConfig(path.join(tmp, 'nope.yml'));
  assert.deepEqual(cfg, DEFAULTS);
  assert.notEqual(cfg.git, DEFAULTS.git);
});

test('loadConfig: nested sections override defaults, comments ignored', () => {
  const cfg = loadConfig(
    write('# top\ndispatcher:\n  max_parallel_workers: 7 # many\n  paused: true\ngit:\n  base_branch: main\n'),
  );
  assert.equal(cfg.dispatcher.max_parallel_workers, 7);
  assert.equal(cfg.dispatcher.paused, true);
  assert.equal(cfg.dispatcher.poll_interval_minutes, DEFAULTS.dispatcher.poll_interval_minutes);
  assert.equal(cfg.git.base_branch, 'main');
  assert.deepEqual(cfg.warnings, []);
});

test('loadConfig: list value and unknown section', () => {
  const cfg = loadConfig(write('workers:\n  allowed_tools: [Bash, Edit]\nextra:\n  k: v\n'));
  assert.deepEqual(cfg.workers.allowed_tools, ['Bash', 'Edit']);
  assert.deepEqual((cfg as unknown as Record<string, unknown>)['extra'], { k: 'v' });
});

test('loadConfig: invalid effort warns and resets to null', () => {
  const cfg = loadConfig(write('workers:\n  effort: turbo\nreviewer:\n  effort: low\n'));
  assert.equal(cfg.workers.effort, null);
  assert.equal(cfg.reviewer.effort, 'low');
  assert.equal(cfg.warnings?.length, 1);
  assert.match(cfg.warnings?.[0] ?? '', /workers\.effort is "turbo"/);
});

test("loadConfig: every key of config.example.yml parses to a value of the default's type", () => {
  const example = path.resolve(import.meta.dirname, '../../sf/config.example.yml');
  const cfg = loadConfig(example) as unknown as Record<string, Record<string, unknown>>;
  const defaults = DEFAULTS as unknown as Record<string, Record<string, unknown>>;
  let keys = 0;
  for (const [sec, vals] of Object.entries(defaults)) {
    for (const [key, def] of Object.entries(vals)) {
      keys++;
      const got = (cfg[sec] as Record<string, unknown>)[key];
      if (def !== null && got !== null) assert.equal(typeof got, typeof def, `${sec}.${key}`);
    }
  }
  assert.ok(keys > 30);
  // the example file documents each key as `key: value`, so each one appears in it
  const text = fs.readFileSync(example, 'utf8');
  for (const [sec, vals] of Object.entries(defaults))
    for (const key of Object.keys(vals)) assert.match(text, new RegExp(`^\\s+${key}:`, 'm'), `${sec}.${key}`);
  assert.deepEqual(cfg['warnings' as string], [] as unknown as Record<string, unknown>);
});

test('DEFAULTS.dispatcher.poll_interval_minutes matches the documented default in config.example.yml', () => {
  const example = path.resolve(import.meta.dirname, '../../sf/config.example.yml');
  assert.equal(loadConfig(example).dispatcher.poll_interval_minutes, DEFAULTS.dispatcher.poll_interval_minutes);
  assert.equal(DEFAULTS.dispatcher.poll_interval_minutes, 1);
});

test('config.example.yml: merge.protected_paths loads as the default list', () => {
  const f = path.resolve(import.meta.dirname, '../../sf/config.example.yml');
  assert.deepEqual(loadConfig(f).merge.protected_paths, DEFAULTS.merge.protected_paths);
});

test('reviewer.run_checks: modes, legacy booleans, invalid value', () => {
  const rc = (v: string) => loadConfig(write(`reviewer:\n  run_checks: ${v}\n`));
  assert.equal(loadConfig(write('')).reviewer.run_checks, 'when_no_ci');
  assert.equal(rc('always').reviewer.run_checks, 'always');
  assert.equal(rc('never').reviewer.run_checks, 'never');
  assert.equal(rc('true').reviewer.run_checks, 'when_no_ci');
  assert.equal(rc('false').reviewer.run_checks, 'never');
  const bad = rc('sometimes');
  assert.equal(bad.reviewer.run_checks, 'when_no_ci');
  assert.ok(bad.warnings?.some((w) => w.includes('reviewer.run_checks')));
});

test('loadConfig: lane caps default to 4 and 1', () => {
  const cfg = loadConfig(write('dispatcher:\n  paused: false\n'));
  assert.equal(cfg.dispatcher.max_network_calls, 4);
  assert.equal(cfg.dispatcher.max_heavy_commands, 1);
  assert.deepEqual(cfg.warnings, []);
});

test('loadConfig: lane caps below 1 or not numbers warn naming the key', () => {
  const cfg = loadConfig(write('dispatcher:\n  max_network_calls: 0\n  max_heavy_commands: lots\n'));
  assert.equal(cfg.dispatcher.max_network_calls, 4);
  assert.equal(cfg.dispatcher.max_heavy_commands, 1);
  assert.ok(cfg.warnings?.some((w) => w.includes('dispatcher.max_network_calls')));
  assert.ok(cfg.warnings?.some((w) => w.includes('dispatcher.max_heavy_commands')));
});

test('auditor: defaults, overrides, null falls back', () => {
  const d = loadConfig(write('')).auditor;
  assert.equal(d.model, 'opus');
  assert.equal(d.effort, 'high');
  assert.equal(d.max_minutes, 30);
  assert.equal(d.max_parallel_auditors, 1);
  assert.deepEqual(DEFAULTS.auditor, d);
  const o = loadConfig(
    write('auditor:\n  model: sonnet\n  effort: low\n  max_minutes: 5\n  max_parallel_auditors: 3\n'),
  ).auditor;
  assert.deepEqual(o, { model: 'sonnet', effort: 'low', max_minutes: 5, max_parallel_auditors: 3 });
});

test('status_line: defaults, a configured value, and an invalid one falling back with a warning', () => {
  assert.deepEqual(loadConfig('/nonexistent/config.yml').status_line, {
    disk_warn_mb: 51200,
    disk_alert_mb: 20480,
    usage_7d_pct: 70,
  });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sl-'));
  const f = path.join(d, 'config.yml');
  fs.writeFileSync(f, 'status_line:\n  disk_warn_mb: 1000\n  disk_alert_mb: lots\n  usage_7d_pct: -5\n');
  const cfg = loadConfig(f);
  assert.equal(cfg.status_line.disk_warn_mb, 1000);
  assert.equal(cfg.status_line.disk_alert_mb, 20480);
  assert.equal(cfg.status_line.usage_7d_pct, 70);
  assert.equal(cfg.warnings?.filter((w) => w.includes('status_line.')).length, 2);
  fs.writeFileSync(f, 'dispatcher:\n  paused: true\n');
  assert.equal(loadConfig(f).status_line.usage_7d_pct, 70);
});

test('loadConfig: freeze_gap_minutes and weekly_usage_guard_pct are validated', () => {
  const ok = loadConfig(write('dispatcher:\n  freeze_gap_minutes: 20\nbudget:\n  weekly_usage_guard_pct: 80\n'));
  assert.equal(ok.dispatcher.freeze_gap_minutes, 20);
  assert.equal(ok.budget.weekly_usage_guard_pct, 80);
  assert.deepEqual(ok.warnings, []);
  const missing = loadConfig(write('dispatcher:\n  poll_interval_minutes: 1\n'));
  assert.equal(missing.dispatcher.freeze_gap_minutes, 30);
  assert.equal(missing.budget.weekly_usage_guard_pct, null);
  assert.deepEqual(missing.warnings, []);
  for (const v of ['0', '101', 'lots']) {
    const c = loadConfig(write(`budget:\n  weekly_usage_guard_pct: ${v}\n`));
    assert.equal(c.budget.weekly_usage_guard_pct, null);
    assert.ok(c.warnings?.some((w) => w.includes('weekly_usage_guard_pct')));
  }
  const low = loadConfig(write('dispatcher:\n  poll_interval_minutes: 5\n  freeze_gap_minutes: 2\n'));
  assert.equal(low.dispatcher.freeze_gap_minutes, 30);
  assert.ok(low.warnings?.some((w) => w.includes('freeze_gap_minutes')));
  const bad = loadConfig(write('dispatcher:\n  freeze_gap_minutes: soon\n'));
  assert.equal(bad.dispatcher.freeze_gap_minutes, 30);
  assert.ok(bad.warnings?.some((w) => w.includes('freeze_gap_minutes')));
});

test('gardener: defaults, overrides with per-repo maps, invalid values warn', () => {
  const d = loadConfig(write('')).gardener;
  assert.deepEqual(d, DEFAULTS.gardener);
  assert.equal(d.model, 'sonnet');
  assert.equal(d.effort, 'low');
  assert.equal(d.max_files, 5);
  assert.equal(d.max_changed_lines, 150);
  assert.equal(d.pr_timeout_days, 7);
  assert.deepEqual(d.tools, {});
  const o = loadConfig(
    write(
      'gardener:\n  model: opus\n  max_files: 3\n  tools:\n    web: [pnpm lint, pnpm test]\n  forbidden_paths:\n    web: [".github/**"]\n',
    ),
  );
  assert.equal(o.gardener.model, 'opus');
  assert.equal(o.gardener.max_files, 3);
  assert.equal(o.gardener.max_changed_lines, 150);
  assert.deepEqual(o.gardener.tools, { web: ['pnpm lint', 'pnpm test'] });
  assert.deepEqual(o.gardener.forbidden_paths, { web: ['.github/**'] });
  const bad = loadConfig(write('gardener:\n  max_files: 0\n  effort: huge\n  tools:\n    web: pnpm lint\n'));
  assert.equal(bad.gardener.max_files, 5);
  assert.equal(bad.gardener.effort, null);
  assert.deepEqual(bad.gardener.tools, {});
  assert.equal(bad.warnings?.filter((w) => w.includes('gardener.')).length, 3);
});

test('the example config loads with the gardener defaults and no warning', () => {
  const cfg = loadConfig(new URL('../../sf/config.example.yml', import.meta.url).pathname);
  assert.deepEqual(cfg.gardener, DEFAULTS.gardener);
  assert.deepEqual(cfg.warnings, []);
});

test('control_sync: defaults, overrides, invalid values warn', () => {
  assert.deepEqual(loadConfig(write('')).control_sync, DEFAULTS.control_sync);
  assert.equal(DEFAULTS.control_sync.mode, 'off');
  assert.deepEqual(DEFAULTS.control_sync.paths, ['tasks/', 'projects/', 'ideas/']);
  const o = loadConfig(
    write(
      'control_sync:\n  mode: push\n  interval_minutes: 5\n  paths: [tasks/, config.yml]\n  author_name: Bot\n  author_email: bot@example.com\n',
    ),
  );
  assert.deepEqual(o.control_sync, {
    mode: 'push',
    interval_minutes: 5,
    paths: ['tasks/', 'config.yml'],
    author_name: 'Bot',
    author_email: 'bot@example.com',
  });
  assert.deepEqual(o.warnings, []);
  const bad = loadConfig(
    write('control_sync:\n  mode: sometimes\n  interval_minutes: 0\n  paths: tasks/\n  author_name: 5\n'),
  );
  assert.deepEqual(bad.control_sync, DEFAULTS.control_sync);
  for (const k of ['mode', 'interval_minutes', 'paths', 'author_name'])
    assert.ok(
      bad.warnings?.some((w) => w.includes(`control_sync.${k}`)),
      k,
    );
});

test('loadConfig: workers.max_parallel_builders defaults to null and a bad value warns', () => {
  assert.equal(loadConfig(write('workers:\n  run_tests: true\n')).workers.max_parallel_builders, null);
  assert.equal(loadConfig(write('workers:\n  max_parallel_builders: 2\n')).workers.max_parallel_builders, 2);
  for (const bad of ['0', 'lots', '1.5']) {
    const cfg = loadConfig(write(`workers:\n  max_parallel_builders: ${bad}\n`));
    assert.equal(cfg.workers.max_parallel_builders, null);
    assert.ok(cfg.warnings?.some((w) => w.includes('workers.max_parallel_builders')));
  }
});

test('tracker: off by default, overrides apply, invalid values warn', () => {
  const d = loadConfig(write(''));
  assert.deepEqual(d.tracker, DEFAULTS.tracker);
  assert.equal(d.tracker.enabled, false);
  assert.equal(d.tracker.label, 'factory');
  assert.equal(d.tracker.authors, 'collaborators');
  assert.equal(d.tracker.status_labels.todo, 'factory:todo');
  assert.equal(d.tracker.priority_labels.critical, 'priority:critical');
  const o = loadConfig(
    write('tracker:\n  enabled: true\n  label: bot\n  authors: [alice]\n  status_labels:\n    todo: bot:todo\n'),
  );
  assert.equal(o.tracker.enabled, true);
  assert.equal(o.tracker.label, 'bot');
  assert.deepEqual(o.tracker.authors, ['alice']);
  assert.equal(o.tracker.status_labels.todo, 'bot:todo');
  assert.equal(o.tracker.status_labels.done, 'factory:done');
  assert.deepEqual(o.warnings, []);
  const bad = loadConfig(
    write('tracker:\n  enabled: yes please\n  label:\n  colour: red\n  status_labels:\n    todo: ""\n    later: x\n'),
  );
  assert.equal(bad.tracker.enabled, false);
  assert.equal(bad.tracker.label, 'factory');
  assert.equal(bad.tracker.status_labels.todo, 'factory:todo');
  assert.ok(bad.warnings?.some((w) => w.includes('tracker.enabled')));
  assert.ok(bad.warnings?.some((w) => w.includes('tracker.label')));
  assert.ok(bad.warnings?.some((w) => w.includes('tracker.colour')));
  assert.ok(bad.warnings?.some((w) => w.includes('tracker.status_labels.later')));
  assert.ok(bad.warnings?.some((w) => w.includes('tracker.status_labels.todo')));
  const dup = loadConfig(write('tracker:\n  label: factory:todo\n'));
  assert.ok(dup.warnings?.some((w) => w.includes('must all differ')));
});
