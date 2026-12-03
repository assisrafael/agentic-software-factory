---
status: done
repo: .
depends_on: [SF-0021, SF-0023]
touches: [packages/sf/test/]
started: 2026-12-03 02:24
updated: 2026-12-03 02:29
branch: task/SF-0027-engine-unit-tests
pr: https://github.com/assisrafael/agentic-software-factory/pull/49
base_sha: 7eac96114973158eb5635976602c56c4b1a39d87
ci_state: green
ci_rerun_sha: 05d7a67d93a75046168091bfe431c0070e8b43c0
ci_rerun_at: 1796264648410
review_verdict: approved
ci_round: 1
rework_reason: ci
reviewed_sha: 2a72e59834991553cad6dfacd7c5776dd972b31b
---

# Unit tests across the engine

## Goal
The remaining untested engine logic has `node:test` coverage.

## Details
Add tests for what earlier tasks left uncovered: the scheduling pass (eligibility, dependency blocking, `blocked_dep`, priority order, overlap holding, pause, usage-limit hold, circuit breaker) and `merge` (clean sync, conflict handoff, ff-only, re-review modes) against temp git repos and a fake agent runner. Do not change engine behavior; if a bug shows, record it in the Log and write the test for the correct behavior only when the fix is trivial. Report coverage gaps in the Log.

## Acceptance criteria
- `pnpm test` passes and runs in under two minutes.
- Tests cover each numbered step of the dispatcher pass in the README.

## Log

- 2026-12-03 02:20 dispatcher started builder in <worktree>
- 2026-12-03 02:23 builder: added test/pass.test.ts (23 tests, pass steps 1-5) and test/merge.test.ts (12 tests, no-PR merge); pnpm test 207 pass in ~8s; PR #49
- 2026-12-03 02:40 builder: CI "Dist is up to date" failed (stale dist vs merge with main); merged origin/main, rebuilt dist, pushed; pnpm test 211 pass, build:check clean
- 2026-12-03 02:23 no engine bugs found, no engine changes. Coverage gaps: a real ff-only failure (base moving mid-merge, merge_attempts increment), landPr success path with gh merge, planner start in the pass, dirty-checkout retry loop (sleeps 6s, only tested dry), reviewer/scout starts in a real pass
- 2026-12-03 02:24 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/49 (checks); sent back for CI round 1 of 3, no review
- 2026-12-03 02:24 dispatcher started builder in <worktree>
- 2026-12-03 02:25 dispatcher started reviewer for 2a72e59
- 2026-12-03 02:26 review approved (round 1), waiting for your merge
- 2026-12-03 02:26 PR https://github.com/assisrafael/agentic-software-factory/pull/49 labeled approved
- 2026-12-03 02:29 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-03 02:29 done: PR merged
- 2026-12-03 02:29 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:24) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/49). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Dist is up to date
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47019252757/job/143956509693
  log tail:
  > checks	Dist is up to date	﻿2026-12-03T02:23:40.5570242Z ##[group]Run pnpm build:check
  > checks	Dist is up to date	2026-12-03T02:23:40.5570541Z ^[[36;1mpnpm build:check^[[0m
  > checks	Dist is up to date	2026-12-03T02:23:40.5602720Z shell: /usr/bin/bash -e {0}
  > checks	Dist is up to date	2026-12-03T02:23:40.5603116Z env:
  > checks	Dist is up to date	2026-12-03T02:23:40.5603389Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Dist is up to date	2026-12-03T02:23:40.5603703Z ##[endgroup]
  > checks	Dist is up to date	2026-12-03T02:23:40.5822537Z $ pnpm build && git diff --exit-code packages/sf/dist
  > checks	Dist is up to date	2026-12-03T02:23:40.5973492Z $ node packages/sf/build.mjs
  > checks	Dist is up to date	2026-12-03T02:23:40.6671670Z diff --git a/packages/sf/dist/dispatch.mjs b/packages/sf/dist/dispatch.mjs
  > checks	Dist is up to date	2026-12-03T02:23:40.6672730Z index e4f5dca..4cc29db 100755
  > checks	Dist is up to date	2026-12-03T02:23:40.6673210Z --- a/packages/sf/dist/dispatch.mjs
  > checks	Dist is up to date	2026-12-03T02:23:40.6673705Z +++ b/packages/sf/dist/dispatch.mjs
  > checks	Dist is up to date	2026-12-03T02:23:40.6674283Z @@ -2752,7 +2752,7 @@ function guardPr(t, cfg, repo, tip, v, act) {
  > checks	Dist is up to date	2026-12-03T02:23:40.6674988Z    const labelOk = !label || !!v.labels?.some((l) => l.name === label) === !approved;
  > checks	Dist is up to date	2026-12-03T02:23:40.6675820Z    if (draftOk && labelOk) return;
  > checks	Dist is up to date	2026-12-03T02:23:40.6676299Z    if (act.dry) return;
  > checks	Dist is up to date	2026-12-03T02:23:40.6676773Z -  const text = fs20.readFileSync(t.file, "utf8");
  > checks	Dist is up to date	2026-12-03T02:23:40.6677304Z +  const text = fs21.readFileSync(t.file, "utf8");
  > checks	Dist is up to date	2026-12-03T02:23:40.6677799Z    const start = text.search(/^## Log\s*$/m);
  > checks	Dist is up to date	2026-12-03T02:23:40.6678272Z    const rest = start < 0 ? "" : text.slice(start + 6);
  > checks	Dist is up to date	2026-12-03T02:23:40.6678785Z    const next = rest.search(/^## /m);
  > checks	Dist is up to date	2026-12-03T02:23:40.6679297Z @@ -2767,7 +2767,7 @@ function guardIdle(cfg, say, act) {
  > checks	Dist is up to date	2026-12-03T02:23:40.6679738Z      const { branch, pr } = t.fm;
  > checks	Dist is up to date	2026-12-03T02:23:40.6680182Z      const repo = repoOf(t);
  > checks	Dist is up to date	2026-12-03T02:23:40.6680762Z      if (t.fm.status !== "todo" && t.fm.status !== "blocked" || !repo || !branch || !pr) continue;
  > checks	Dist is up to date	2026-12-03T02:23:40.6681635Z -    if (!fs20.existsSync(repo) || !gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`)) continue;
  > checks	Dist is up to date	2026-12-03T02:23:40.6683081Z +    if (!fs21.existsSync(repo) || !gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`)) continue;
  > checks	Dist is up to date	2026-12-03T02:23:40.6683687Z      try {
  > checks	Dist is up to date	2026-12-03T02:23:40.6684175Z        guardPr(t, cfg, repo, git(repo, "rev-parse", branch), readView(repo, pr), act);
  > checks	Dist is up to date	2026-12-03T02:23:40.6684747Z      } catch (e) {
  > checks	Dist is up to date	2026-12-03T02:23:40.6715810Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Dist is up to date	2026-12-03T02:23:40.6734863Z ##[error]Process completed with exit code 1.
  > 

### Round 1 (2026-12-03 02:25) - approved

Reviewed tip 2a72e59 against `origin/main...HEAD`: `test/pass.test.ts` (new), `test/merge.test.ts` (new) and a 4-line `dist/dispatch.mjs` rebuild. `test/guard.test.ts` and the rest of the diff against the base commit come from the merged main (#46), not this task.

Checks (all from the worktree):
- `pnpm test`: 211 pass, 0 fail, ~8 s (limit: 2 min).
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`: clean.
- `pnpm build:check`: clean, `git status` unchanged. The earlier red CI step "Dist is up to date" (`fs20` -> `fs21` in `dist/dispatch.mjs`) is fixed by the rebuild.

Acceptance criteria:
- `pnpm test` passes and runs well under two minutes: met.
- Every numbered dispatcher-pass step has tests: step 1 (crash with and without recovery, `max_task_hours`), 2 (branch and PR paths), 3 (stale doing), 4 (dependencies, `blocked_dep`, priority order, slots, paused project, retry backoff, overlap, scout, pause, usage limit, circuit breaker), 5 (real start creates worktree, branch, record; dry pass changes nothing).
- Details: `merge` tests cover clean sync, conflict handoff (resolver started, no slot, round limit), ff-only, the three `rereview` modes and the dry run, using temp git repos and a fake `claude`/`gh`. No engine source changed, and the Log reports the coverage gaps.

Findings:
- nit, `packages/sf/test/pass.test.ts:215`: `has(...no longer depends...) || has(...would start...)` accepts either outcome, so it checks little. Assert the resume message, or assert the final state only, as lines 216-218 already do.
- nit, `packages/sf/test/pass.test.ts:137-152`: the comment about "the empty one differs from base_sha only by recording" is confusing, and `newBase`/`assert.notEqual(newBase, baseSha)` after the assertions check nothing useful. Drop them or move the check before the pass.
- nit, `packages/sf/test/pass.test.ts:11` and `packages/sf/test/merge.test.ts:11`: the temp roots (`sf-pass-*`, `sf-merge-*`) are never removed, so each run leaves a few repos and worktrees in `os.tmpdir()`. An `after()` that removes them would fix it.
- nit, `packages/sf/dist/dispatch.mjs`: the diff to origin/main is only the `fs20` -> `fs21` rename, which a task that touches only `test/` would not normally carry. It is needed for the green `build:check`, so keep it.
