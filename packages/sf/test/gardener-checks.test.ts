import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkChange, coverageDrops, parseCoverage, type CheckDeps } from '../src/agents/gardener-checks.ts';

const fake = (cmds: Record<string, string | Error>, base: Record<string, string>) => {
  const log: string[] = [];
  let at = 'head';
  const deps: CheckDeps = {
    exec: async (c) => {
      log.push(`${at}:${c}`);
      const r = at === 'base' && c in base ? base[c]! : cmds[c];
      if (r instanceof Error) throw r;
      return r ?? '';
    },
    checkout: async (ref) => {
      at = ref === 'BASE' ? 'base' : 'head';
      log.push(`checkout ${ref}`);
    },
  };
  return { deps, log };
};
const input = (deps: CheckDeps, over = {}) => ({
  cwd: '/w',
  base: 'BASE',
  head: 'HEAD',
  checks: ['build', 'test', 'lint'],
  coverage: ['cov'],
  remaining: (f: string) => f !== 'src/dead.ts',
  deps,
  ...over,
});
const reasons = (r: Awaited<ReturnType<typeof checkChange>>) => (r.ok ? [] : r.reasons);

test('all checks and equal coverage pass', async () => {
  const { deps } = fake({ cov: '{"src/a.ts": 80}' }, {});
  assert.deepEqual(await checkChange(input(deps)), { ok: true });
});

test('a failing build, test or lint rejects with the check named', async () => {
  for (const c of ['build', 'test', 'lint']) {
    const { deps, log } = fake({ [c]: Object.assign(new Error('x'), { stderr: 'boom' }), cov: '{}' }, {});
    const r = await checkChange(input(deps));
    assert.match(reasons(r).join(), new RegExp(`check failed: ${c}: boom`));
    assert.ok(!log.some((l) => l.endsWith(':cov')), 'coverage is not run after a failed check');
  }
});

test('a coverage drop in a remaining file rejects', async () => {
  const { deps, log } = fake({ cov: '{"src/a.ts": 70}' }, { cov: '{"src/a.ts": 80}' });
  const r = await checkChange(input(deps));
  assert.match(reasons(r).join(), /coverage dropped: src\/a\.ts \(80% to 70%\)/);
  assert.equal(log.at(-1), 'checkout HEAD', 'the worktree returns to the change');
});

test('removing dead code with its tests is not a drop', async () => {
  const { deps } = fake({ cov: '{"src/a.ts": 80}' }, { cov: '{"src/a.ts": 80, "src/dead.ts": 100}' });
  assert.deepEqual(await checkChange(input(deps)), { ok: true });
  assert.deepEqual(
    coverageDrops({ x: 50 }, {}, () => true),
    [],
  );
});

test('unreadable coverage output rejects', async () => {
  const { deps } = fake({ cov: 'no json' }, {});
  assert.match(reasons(await checkChange(input(deps))).join(), /not a JSON object/);
  assert.equal(parseCoverage('{"a":"x"}'), null);
});

test('no checks configured passes without running anything', async () => {
  const { deps, log } = fake({}, {});
  assert.deepEqual(await checkChange(input(deps, { checks: [], coverage: [] })), { ok: true });
  assert.deepEqual(log, []);
});
