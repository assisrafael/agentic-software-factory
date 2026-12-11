import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cs-ctl-'));
const { syncControl, resetControlSync, readControlSync, controlSyncLine } = await import('../src/control-sync.ts');

const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();
const cfg = (mode: string, extra = {}) => ({
  mode,
  interval_minutes: 10,
  paths: ['tasks/'],
  author_name: 'factory',
  author_email: 'f@x',
  ...extra,
});
const write = (dir: string, f: string, c: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
  fs.writeFileSync(path.join(dir, f), c);
};
function setup() {
  resetControlSync();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cs-'));
  const origin = path.join(root, 'origin.git');
  g(root, 'init', '-q', '--bare', '-b', 'main', origin);
  const a = path.join(root, 'a');
  g(root, 'clone', '-q', origin, a);
  g(a, 'checkout', '-q', '-B', 'main');
  write(a, 'tasks/x.md', '1\n');
  write(a, 'other.txt', '1\n');
  g(a, 'add', '.');
  g(a, 'commit', '-qm', 'init');
  g(a, 'push', '-q', '-u', 'origin', 'main');
  const b = path.join(root, 'b');
  g(root, 'clone', '-q', origin, b);
  return { a, b, origin };
}

test('off changes nothing', async () => {
  const { a } = setup();
  write(a, 'tasks/x.md', '2\n');
  assert.deepEqual(await syncControl(a, cfg('off')), []);
  assert.match(g(a, 'status', '--porcelain'), /tasks/);
});

test('commit mode commits only paths, with the author', async () => {
  const { a, origin } = setup();
  write(a, 'tasks/x.md', '2\n');
  write(a, 'other.txt', '2\n');
  const out = await syncControl(a, cfg('commit'));
  assert.deepEqual(out, ['control sync: committed factory files']);
  assert.equal(g(a, 'log', '-1', '--format=%an %ae'), 'factory f@x');
  assert.equal(g(a, 'show', '--name-only', '--format=', 'HEAD'), 'tasks/x.md');
  assert.match(g(a, 'status', '--porcelain'), /other.txt/);
  assert.notEqual(g(a, 'rev-parse', 'HEAD'), g(origin, 'rev-parse', 'main'));
});

test('interval holds back a second attempt', async () => {
  const { a } = setup();
  write(a, 'tasks/x.md', '2\n');
  await syncControl(a, cfg('commit'), 1000);
  write(a, 'tasks/x.md', '3\n');
  assert.deepEqual(await syncControl(a, cfg('commit'), 2000), []);
  assert.equal((await syncControl(a, cfg('commit'), 1000 + 11 * 60_000)).length, 1);
});

test('push mode pushes', async () => {
  const { a, origin } = setup();
  write(a, 'tasks/x.md', '2\n');
  const out = await syncControl(a, cfg('push'));
  assert.deepEqual(out, ['control sync: committed factory files', 'control sync: pushed main']);
  assert.equal(g(a, 'rev-parse', 'HEAD'), g(origin, 'rev-parse', 'main'));
});

test('push mode rebases onto a moved origin', async () => {
  const { a, b, origin } = setup();
  write(b, 'tasks/y.md', 'y\n');
  g(b, 'add', '.');
  g(b, 'commit', '-qm', 'y');
  g(b, 'push', '-q');
  write(a, 'tasks/x.md', '2\n');
  await syncControl(a, cfg('push'));
  assert.equal(g(a, 'rev-parse', 'HEAD'), g(origin, 'rev-parse', 'main'));
  assert.ok(fs.existsSync(path.join(a, 'tasks/y.md')));
  assert.equal(g(a, 'rev-list', '--count', 'HEAD'), '3');
});

test('a rebase conflict is aborted once, commit kept, retried only when origin moves', async () => {
  const { a, b, origin } = setup();
  write(b, 'tasks/x.md', 'theirs\n');
  g(b, 'commit', '-qam', 'theirs');
  g(b, 'push', '-q');
  write(a, 'tasks/x.md', 'mine\n');
  const out = await syncControl(a, cfg('push'), 0);
  assert.equal(out.length, 2);
  assert.match(out[1]!, /rebase onto origin\/main failed, aborted/);
  assert.ok(!fs.existsSync(path.join(a, '.git/rebase-merge')));
  assert.equal(g(a, 'status', '--porcelain', '--', 'tasks'), '');
  assert.equal(fs.readFileSync(path.join(a, 'tasks/x.md'), 'utf8'), 'mine\n');
  assert.equal(g(a, 'log', '-1', '--format=%s'), 'Sync factory files');
  assert.deepEqual(await syncControl(a, cfg('push'), 20 * 60_000), []);
  // origin moves: the retry happens (and conflicts again, a distinct state but same message is logged once)
  write(b, 'tasks/z.md', 'z\n');
  g(b, 'add', '.');
  g(b, 'commit', '-qm', 'z');
  g(b, 'push', '-q');
  assert.deepEqual(await syncControl(a, cfg('push'), 40 * 60_000), []);
  assert.notEqual(g(a, 'rev-parse', 'HEAD'), g(origin, 'rev-parse', 'main'));
});

test('skipped while a rebase is in progress, logged once', async () => {
  const { a } = setup();
  write(a, 'tasks/x.md', '2\n');
  fs.mkdirSync(path.join(a, '.git/rebase-merge'));
  const out = await syncControl(a, cfg('commit'), 0);
  assert.deepEqual(out, ['control sync: skipped, rebase-merge present']);
  assert.deepEqual(await syncControl(a, cfg('commit'), 1), []);
  assert.match(g(a, 'status', '--porcelain'), /tasks/);
});

test('a failed push is logged once per distinct error', async () => {
  const { a, origin } = setup();
  g(a, 'remote', 'set-url', 'origin', path.join(origin, 'missing'));
  write(a, 'tasks/x.md', '2\n');
  const out = await syncControl(a, cfg('push'), 0);
  assert.equal(out.length, 2);
  assert.match(out[1]!, /push failed/);
  assert.deepEqual(await syncControl(a, cfg('push'), 20 * 60_000), []);
});

test('the sync state file records the last good sync, a conflict and its recovery', async () => {
  const { a, b } = setup();
  write(a, 'tasks/x.md', '2\n');
  await syncControl(a, cfg('push'), Date.UTC(2026, 0, 1, 10, 0));
  const ok = readControlSync(a)!;
  assert.equal(ok.problem, null);
  assert.equal(ok.last_ok, '2026-01-01T10:00:00.000Z');
  assert.deepEqual(controlSyncLine(ok), { text: 'factory folder last synced 2026-01-01 10:00', needsYou: false });

  g(b, 'pull', '-q');
  write(b, 'tasks/x.md', 'theirs\n');
  g(b, 'commit', '-qam', 'theirs');
  g(b, 'push', '-q');
  write(a, 'tasks/x.md', 'mine\n');
  await syncControl(a, cfg('push'), Date.UTC(2026, 0, 1, 11, 0));
  const bad = readControlSync(a)!;
  assert.match(bad.problem!, /conflicts, local commits kept/);
  assert.equal(bad.last_ok, '2026-01-01T10:00:00.000Z');
  assert.equal(controlSyncLine(bad).needsYou, true);
  // still conflicted on the next attempt (origin has not moved): the problem stays
  await syncControl(a, cfg('push'), Date.UTC(2026, 0, 1, 12, 0));
  assert.match(readControlSync(a)!.problem!, /conflicts/);
  assert.equal(fs.readFileSync(path.join(a, 'tasks/x.md'), 'utf8'), 'mine\n');
});

test('a failed push is a problem in the state file; nothing is written when off', async () => {
  const { a, origin } = setup();
  await syncControl(a, cfg('off'));
  assert.equal(readControlSync(a), null);
  g(a, 'remote', 'set-url', 'origin', path.join(origin, 'missing'));
  write(a, 'tasks/x.md', '2\n');
  await syncControl(a, cfg('push'), 0);
  assert.match(readControlSync(a)!.problem!, /push failed/);
});
