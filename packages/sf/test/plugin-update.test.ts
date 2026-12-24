// `dispatch update-plugin`: the order of the steps, what is left alone, and what a failure leaves behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updatePlugin, type Deps, type Installed } from '../src/plugin-update.ts';

const ROOT = '/plugins/cache/software-factory/sf/0.1.0';
const OPTS = { dryRun: false, waitSeconds: 0, pluginRoot: ROOT, node: 'node' };

function fake(
  over: Partial<{
    sha: string | null;
    head: string | null;
    live: number[];
    running: boolean;
    paused: boolean;
    fail: string; // a command line that fails
    afterInstall: string | null; // the sha installed_plugins.json shows after the install
  }> = {},
) {
  const calls: string[] = [];
  let sha = over.sha === undefined ? 'aaaaaaa1111' : over.sha;
  const head = over.head === undefined ? 'bbbbbbb2222' : over.head;
  const live = [...(over.live ?? [0])];
  const deps: Deps = {
    installed: (): Installed => ({ id: 'sf@software-factory', sha }),
    marketplaceHead: () => head,
    liveAgents: () => (live.length > 1 ? (live.shift() as number) : (live[0] as number)),
    running: () => over.running ?? true,
    paused: () => over.paused ?? false,
    sh(cmd, args) {
      const line = args.join(' ').replace(ROOT, '<root>');
      calls.push(line);
      if (over.fail && line.includes(over.fail)) return { ok: false, out: 'boom' };
      if (line.includes('plugin install')) sha = over.afterInstall === undefined ? head : over.afterInstall;
      return { ok: true, out: '' };
    },
    sleep: async () => {},
    log: () => {},
  };
  return { deps, calls };
}

test('reinstalls in order: refresh, pause, uninstall, install, restart, resume', async () => {
  const { deps, calls } = fake();
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(calls, [
    'plugin marketplace update software-factory',
    '<root>/dist/view.mjs pause',
    'plugin uninstall sf@software-factory',
    'plugin install sf@software-factory',
    '<root>/dist/dispatch.mjs restart',
    '<root>/dist/view.mjs resume',
  ]);
  assert.match(r.message, /aaaaaaa -> bbbbbbb/);
});

test('does nothing when the installed commit is already the marketplace commit', async () => {
  const { deps, calls } = fake({ sha: 'bbbbbbb2222' });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, true);
  assert.match(r.message, /already at bbbbbbb/);
  assert.deepEqual(calls, ['plugin marketplace update software-factory']);
});

test('--dry-run lists the steps and runs nothing', async () => {
  const { deps, calls } = fake();
  const r = await updatePlugin(deps, { ...OPTS, dryRun: true });
  assert.equal(r.ok, true);
  assert.deepEqual(calls, []);
  assert.match(r.message, /plugin uninstall sf@software-factory/);
});

test('running agents that do not finish: nothing is removed and the dispatcher is resumed', async () => {
  const { deps, calls } = fake({ live: [2] });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, false);
  assert.match(r.message, /2 agent\(s\) still running/);
  assert.ok(!calls.some((c) => c.includes('uninstall')));
  assert.equal(calls.at(-1), '<root>/dist/view.mjs resume');
});

test('waits for agents that finish within --wait', async () => {
  const { deps, calls } = fake({ live: [1, 1, 0] });
  const r = await updatePlugin(deps, { ...OPTS, waitSeconds: 60 });
  assert.equal(r.ok, true, r.message);
  assert.ok(calls.some((c) => c.includes('plugin uninstall')));
});

test('a failed install leaves the dispatcher paused and says what to run', async () => {
  const { deps, calls } = fake({ fail: 'plugin install' });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, false);
  assert.match(r.message, /left paused/);
  assert.match(r.message, /claude plugin install sf@software-factory/);
  assert.ok(!calls.some((c) => c.includes('resume') || c.includes('restart')));
});

test('a failed uninstall changes nothing and resumes', async () => {
  const { deps, calls } = fake({ fail: 'plugin uninstall' });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, false);
  assert.match(r.message, /nothing changed/);
  assert.equal(calls.at(-1), '<root>/dist/view.mjs resume');
  assert.ok(!calls.some((c) => c.includes('plugin install')));
});

test('an installed commit that is not the marketplace commit is an error and stays paused', async () => {
  const { deps, calls } = fake({ afterInstall: 'ccccccc3333' });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, false);
  assert.match(r.message, /installed ccccccc but the marketplace is at bbbbbbb/);
  assert.ok(!calls.some((c) => c.includes('restart') || c.includes('resume')));
});

test('a dispatcher that was paused stays paused and is not restarted by hand', async () => {
  const { deps, calls } = fake({ paused: true });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(calls, [
    'plugin marketplace update software-factory',
    'plugin uninstall sf@software-factory',
    'plugin install sf@software-factory',
  ]);
});

test('a dispatcher that was not running is not restarted, and is left as it was', async () => {
  const { deps, calls } = fake({ running: false });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, true, r.message);
  assert.ok(!calls.some((c) => c.includes('dispatch.mjs restart')));
  assert.equal(calls.at(-1), '<root>/dist/view.mjs resume');
});

test('a marketplace update that fails stops before anything else', async () => {
  const { deps, calls } = fake({ fail: 'marketplace update' });
  const r = await updatePlugin(deps, OPTS);
  assert.equal(r.ok, false);
  assert.equal(calls.length, 1);
});
