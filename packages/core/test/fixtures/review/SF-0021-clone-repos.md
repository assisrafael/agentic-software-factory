## Review

### Round 1 (2026-12-03 01:42) - approved

- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (151 pass, 0 fail) and `build:check` (dist matches) all pass; worktree clean.
- Acceptance: met. `project approve` clones missing `repos:` URLs (draft and `change: draft` paths) before the planner starts; a second run reports nothing cloned. The "clone in approve, not in the dispatcher pass" assumption is logged and tested (`packages/sf/test/clone.test.ts`).
- nit: `packages/sf/src/projects.ts` ~L184-186: the doc comment of `approveProject` ("Approve a plan: ...") now sits above `cloneProjectRepos`, and the new comment sits above the wrong function. Move `cloneProjectRepos` (with its comment) above the `approveProject` comment.
- nit: `packages/sf/test/clone.test.ts` last test: the pass-path guard is a source-text regex check, so it is brittle; it does catch a stray call but not an indirect one. Acceptable.
- nit: `task touches` lists `agents/planner.ts` but it was not changed (cloning lives in `approve`); fine, just noted.

### Round 1 (2026-12-03 02:00) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/42). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Test
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47016023861/job/143945608566
  log tail:
  > ✔ an agent exit event wakes the sleep at once (50.78243ms)
  > checks Test 2026-12-03T01:59:44.3687281Z ✔ live agents and no events: sleeps to the deadline, heartbeat kept (700.181206ms)
  > checks Test 2026-12-03T01:59:44.4686182Z ✔ no watcher or timer remains after the sleep returns (100.047577ms)
  > checks Test 2026-12-03T01:59:44.4748431Z ℹ tests 159
  > checks Test 2026-12-03T01:59:44.4748717Z ℹ suites 0
  > checks Test 2026-12-03T01:59:44.4749069Z ℹ pass 157
  > checks Test 2026-12-03T01:59:44.4749283Z ℹ fail 2
  > checks Test 2026-12-03T01:59:44.4749540Z ℹ cancelled 0
  > checks Test 2026-12-03T01:59:44.4749768Z ℹ skipped 0
  > checks Test 2026-12-03T01:59:44.4749966Z ℹ todo 0
  > checks Test 2026-12-03T01:59:44.4750431Z ℹ duration_ms 5523.183039
  > checks Test 2026-12-03T01:59:44.4756283Z
  > checks Test 2026-12-03T01:59:44.4756491Z ✖ failing tests:
  > checks Test 2026-12-03T01:59:44.4756726Z
  > checks Test 2026-12-03T01:59:44.4756894Z test at packages/sf/test/clone.test.ts:34:1
  > checks Test 2026-12-03T01:59:44.4757411Z ✖ cloneRepo clones into .repos/<name> and is a no-op the second time (21.424628ms)
  > checks Test 2026-12-03T01:59:44.4757908Z AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
  > checks Test 2026-12-03T01:59:44.4758258Z  
  > checks Test 2026-12-03T01:59:44.4758603Z assert.ok(fs.existsSync(path.join(a.path, 'a.txt')))
  > checks Test 2026-12-03T01:59:44.4758901Z  
  > checks Test 2026-12-03T01:59:44.4759421Z at TestContext.<anonymous> (file:///home/runner/work/agentic-software-factory/agentic-software-factory/packages/sf/test/clone.test.ts:39:10)
  > checks Test 2026-12-03T01:59:44.4760040Z at Test.runInAsyncScope (node:async_hooks:226:14)
  > checks Test 2026-12-03T01:59:44.4760575Z at Test.run (node:internal/test_runner/test:1402:25)
  > checks Test 2026-12-03T01:59:44.4760977Z at Test.start (node:internal/test_runner/test:1262:17)
  > checks Test 2026-12-03T01:59:44.4761383Z at startSubtestAfterBootstrap (node:internal/test_runner/harness:387:17) {
  > checks Test 2026-12-03T01:59:44.4761728Z generatedMessage: true,
  > checks Test 2026-12-03T01:59:44.4762038Z code: 'ERR_ASSERTION',
  > checks Test 2026-12-03T01:59:44.4762274Z actual: false,
  > checks Test 2026-12-03T01:59:44.4762506Z expected: true,
  > checks Test 2026-12-03T01:59:44.4762749Z operator: '==',
  > checks Test 2026-12-03T01:59:44.4762964Z diff: 'simple'
  > checks Test 2026-12-03T01:59:44.4763201Z }
  > checks Test 2026-12-03T01:59:44.4763332Z
  > checks Test 2026-12-03T01:59:44.4763474Z test at packages/sf/test/clone.test.ts:58:1
  > checks Test 2026-12-03T01:59:44.4763943Z ✖ approving a project clones its repos: URLs first, once (35.21767ms)
  > checks Test 2026-12-03T01:59:44.4764384Z AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
  > checks Test 2026-12-03T01:59:44.4764723Z  
  > checks Test 2026-12-03T01:59:44.4765067Z assert.ok(fs.existsSync(path.join(WORKSPACE, '.repos', 'demo', 'a.txt')))
  > checks Test 2026-12-03T01:59:44.4765428Z  
  > checks Test 2026-12-03T01:59:44.4765939Z at TestContext.<anonymous> (file:///home/runner/work/agentic-software-factory/agentic-software-factory/packages/sf/test/clone.test.ts:71:10)
  > checks Test 2026-12-03T01:59:44.4766528Z at async Test.run (node:internal/test_runner/test:1409:7)
  > checks Test 2026-12-03T01:59:44.4766974Z at async Test.processPendingSubtests (node:internal/test_runner/test:974:7) {
  > checks Test 2026-12-03T01:59:44.4767356Z generatedMessage: true,
  > checks Test 2026-12-03T01:59:44.4767604Z code: 'ERR_ASSERTION',
  > checks Test 2026-12-03T01:59:44.4767841Z actual: false,
  > checks Test 2026-12-03T01:59:44.4768246Z expected: true,
  > checks Test 2026-12-03T01:59:44.4768496Z operator: '==',
  > checks Test 2026-12-03T01:59:44.4768709Z diff: 'simple'
  > checks Test 2026-12-03T01:59:44.4768918Z }
  > checks Test 2026-12-03T01:59:44.4805915Z [ELIFECYCLE] Test failed. See above for more details.
  > checks Test 2026-12-03T01:59:44.4824860Z ##[error]Process completed with exit code 1.
