import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadConfig, migrateFactory, planMigration, readFormatVersion, formatProblem } from '../src/index.ts';

const CONFIG = `# my settings
dispatcher:
  poll_interval_minutes: 5   # custom
  paused: true

git:
  branch_prefix: work/
`;

/** A version-0 factory: no .factory-version, a config missing most keys. */
const fixture = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-migrate-'));
  fs.writeFileSync(path.join(d, 'config.yml'), CONFIG);
  fs.mkdirSync(path.join(d, 'projects'));
  return d;
};
const snapshot = (d: string) => fs.readFileSync(path.join(d, 'config.yml'), 'utf8');

test('dry run changes nothing and lists the planned changes', () => {
  const d = fixture();
  const out = migrateFactory(d, { dryRun: true }).join('\n');
  assert.match(out, /would migrate factory format 0 -> 1/);
  assert.match(out, /would change config\.yml/);
  assert.match(out, /dispatcher\.max_parallel_workers/);
  assert.match(out, /would change \.factory-version \(new file\)/);
  assert.equal(snapshot(d), CONFIG);
  assert.equal(fs.existsSync(path.join(d, '.factory-version')), false);
  assert.equal(fs.existsSync(path.join(d, '.dispatcher')), false);
});

test('real run upgrades, backs up, keeps values; second run is up to date', () => {
  const d = fixture();
  const out = migrateFactory(d, { now: new Date('2026-01-02T03:04:05Z') }).join('\n');
  assert.match(out, /changed config\.yml/);
  assert.match(out, /backups: \.dispatcher\/migrate-backup\/2026-01-02T03-04-05-000Z\//);
  assert.equal(readFormatVersion(d), 1);
  assert.equal(formatProblem(d), null);
  const backup = path.join(d, '.dispatcher/migrate-backup/2026-01-02T03-04-05-000Z/config.yml');
  assert.equal(fs.readFileSync(backup, 'utf8'), CONFIG);
  const cfg = fs.readFileSync(path.join(d, 'config.yml'), 'utf8');
  assert.match(cfg, /^  # max_parallel_workers: 3$/m);
  assert.match(cfg, /^# workers:$/m);
  assert.match(cfg, /^# status_line:$/m);
  assert.match(cfg, /^#   disk_warn_mb: 51200$/m);
  assert.match(cfg, /^#   disk_alert_mb: 20480$/m);
  assert.match(cfg, /^#   usage_7d_pct: 70$/m);
  assert.match(cfg, /^#   claude_command: claude$/m);
  assert.match(cfg, /^# gardener:$/m);
  assert.match(cfg, /^#   max_changed_lines: 150$/m);
  assert.match(cfg, /^#   pr_timeout_days: 7$/m);
  // existing values and comments are untouched, added keys are only comments
  const loaded = loadConfig(path.join(d, 'config.yml'));
  assert.equal(loaded.dispatcher.poll_interval_minutes, 5);
  assert.equal(loaded.dispatcher.paused, true);
  assert.equal(loaded.git.branch_prefix, 'work/');
  assert.deepEqual(loaded, loadConfig(path.join(d, 'config.yml')));
  assert.equal(loaded.dispatcher.max_parallel_workers, 3);
  assert.match(cfg, /# custom/);
  const again = migrateFactory(d);
  assert.deepEqual(again, ['factory format is up to date (version 1)']);
});

test('config without a file still gets the version file; a newer factory is refused', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-migrate-'));
  const p = planMigration(d);
  assert.deepEqual(
    p.changes.map((c) => c.file),
    ['.factory-version'],
  );
  fs.writeFileSync(path.join(d, '.factory-version'), '99\n');
  assert.throws(() => migrateFactory(d), /update the plugin/);
});

test('steps chain: a later step sees the earlier one, and a gap is an error', () => {
  const d = fixture();
  const steps = [
    { from: 0, to: 1, describe: 'a', plan: () => [{ file: 'x.txt', after: 'one', summary: 'one' }] },
    {
      from: 1,
      to: 2,
      describe: 'b',
      plan: (c: { read(f: string): string | null }) => [
        { file: 'x.txt', after: `${c.read('x.txt')}-two`, summary: 'two' },
      ],
    },
  ];
  const p = planMigration(d, 2, steps);
  assert.equal(p.changes.length, 1);
  assert.equal(p.changes[0]?.after, 'one-two');
  assert.equal(p.changes[0]?.summary, 'one; two');
  assert.throws(() => planMigration(d, 3, steps), /no migration from format version 2/);
});
