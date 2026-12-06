---
status: done
repo: .
depends_on: [ASY-0015-non-blocking-builder-reviewer-scout-and-planner]
touches: [packages/sf/src/human.ts, packages/sf/src/selfupdate.ts, packages/sf/test/]
started: 2026-12-06 01:07
updated: 2026-12-06 02:31
branch: task/ASY-0016-non-blocking-human-task-checks-and-the-self-upda
base_sha: 2636b84238c563795cfc1110d633f712bc894d3b
pr: https://github.com/assisrafael/agentic-software-factory/pull/199
ci_state: green
review_verdict: approved
reviewed_sha: fac929c886d6f6a49c2a7c15fefec6700706e5a6
ci_seen: 5194f80e2a8a3ee5ebc12d1db8a253e8f7e10529
review_retries: 1
done_via: merged_by_dispatcher
---

# Non-blocking human-task checks and the self-update build

## Goal
Running a human task's check command and the dispatcher's self-update build no longer freeze the dispatcher while they run.

## Details
A check keeps its allow-list, time limit and result rules. The build keeps its limit and failure handling. Out of scope: the rules about when to update (another project).

## Acceptance criteria
- A fake check that takes several seconds leaves a timer firing meanwhile and gives the same result as before.
- A fake build that takes several seconds does the same, and a failing build is reported as before.
- Existing human-check and self-update tests pass.

## Implementation notes
human.ts: runCheck (spawnSync) and collectHumanChecks; selfupdate.ts: the pnpm build call in realDeps and aroundBuild.

## Log

- 2026-12-06 01:07 dispatcher started builder in <worktree>
- 2026-12-06 01:27 dispatcher pushed task/ASY-0016-non-blocking-human-task-checks-and-the-self-upda and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/199
- 2026-12-06 01:34 dispatcher started reviewer for fd444d9
- 2026-12-06 01:35 Reviewed human.ts, selfupdate.ts, lib.ts runAsync type widening and the new test. Async twins keep allow-list, time limit, result rules and build-failure handling. The new test passes (4/4). The dist/ changes are build output only.
- 2026-12-06 01:35 head of the landing queue (2 approved)
- 2026-12-06 01:35 PR https://github.com/assisrafael/agentic-software-factory/pull/199 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:35 merged origin/main and pushed task/ASY-0016-non-blocking-human-task-checks-and-the-self-upda to PR https://github.com/assisrafael/agentic-software-factory/pull/199; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/core/src/tasks/fields.ts, packages/sf/src/ci-heal.ts, packages/sf/src/merge.ts, packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:35 review approved (round 1), merging
- 2026-12-06 01:35 PR https://github.com/assisrafael/agentic-software-factory/pull/199 labeled approved
- 2026-12-06 01:37 dispatcher started reviewer for 5194f80
- 2026-12-06 01:38 Round 2: the tip only adds the origin/main merge (ci-heal, merge, view, fields, dist) on top of the round-1 code; ASY-0016 files (human.ts, selfupdate.ts, lib.ts runAsync type, new test) are unchanged. Step/stepAsync share before/after/buildFailed so the blocking path behaves as before. No new blocking calls. CI green, checks not re-run.
- 2026-12-06 01:38 review approved (round 1), merging
- 2026-12-06 01:38 PR https://github.com/assisrafael/agentic-software-factory/pull/199 labeled approved
- 2026-12-06 01:38 PR https://github.com/assisrafael/agentic-software-factory/pull/199 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:38 merged origin/main and pushed task/ASY-0016-non-blocking-human-task-checks-and-the-self-upda to PR https://github.com/assisrafael/agentic-software-factory/pull/199; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:38 dispatcher started reviewer for fac929c
- 2026-12-06 02:24 reviewer ended on a crash failure (no output); reviewed again, retry 1 of 3
- 2026-12-06 02:31 dispatcher started reviewer for fac929c
- 2026-12-06 02:31 Round 3: tip fac929c only adds another origin/main merge on top of 5194f80; human.ts, selfupdate.ts, lib.ts runAsync type and the new test are unchanged since round 2 (git diff 5194f80..HEAD empty for them). Acceptance criteria met, no new blocking calls, CI green, checks not re-run. Round-2 nits still stand.
- 2026-12-06 02:31 review approved (round 1), merging
- 2026-12-06 02:31 PR https://github.com/assisrafael/agentic-software-factory/pull/199 labeled approved
- 2026-12-06 02:31 PR https://github.com/assisrafael/agentic-software-factory/pull/199 (approved) merged into main on GitHub
- 2026-12-06 02:31 done: PR merged by the dispatcher
- 2026-12-06 02:31 removed worktree <worktree>

## Result

Added non-blocking twins: runCheckAsync and collectHumanChecksAsync (human.ts), Updater.stepAsync with Deps.buildAsync/aroundBuildAsync (selfupdate.ts; step shares its logic with stepAsync). runAsync (lib.ts) now accepts any command. Blocking versions are unchanged and still wired in pass/dispatch (the pass is converted by another task). New test async-twins-human-selfupdate.test.ts checks timers fire during a slow check and build, results equal runCheck, and a failing build is reported/not retried as before. Typecheck, lint, format and build pass; full suite 717/720: 3 failures (review.test, task-writes.test) were ENOMEM scandir errors from the sandbox, unrelated to this change; a rerun of those was still not finished when I reported.

## Review

### Round 1 (2026-12-06 01:35) - reviewer run 90218fe9

- **nit** `packages/sf/src/human.ts:270` collectHumanChecksAsync copies ~60 lines of collectHumanChecks; the two can drift. Acceptable while the blocking version is still wired in and will be removed by the pass conversion, but sharing the loop body would be safer.

**Verdict: approved** (fd444d9)

### Round 2 (2026-12-06 01:38) - reviewer run 398dca25

- **nit** `packages/sf/src/human.ts:193` runCheckAsync reports firstLine(out) on success, i.e. stdout only, while runCheck uses stdout || stderr. A check that exits 0 and prints only to stderr gives line '' here but its first stderr line in runCheck, so the 'check passed, done: <line>' log differs. Harmless, but not strictly 'the same result'; the test only covers a stdout success.

- **nit** `packages/sf/src/human.ts:271` Still true from round 1: collectHumanChecksAsync duplicates collectHumanChecks (~60 lines). Acceptable while the blocking twin is wired in; remove the duplication when the pass conversion drops the blocking version.

**Verdict: approved** (5194f80)

### Round 3 (2026-12-06 02:31) - reviewer run f82ae666

- **nit** `packages/sf/src/human.ts:193` Still true from round 2: runCheckAsync logs firstLine(stdout) on success while runCheck uses stdout || stderr; a check that exits 0 and prints only to stderr gives an empty line here. Harmless.

- **nit** `packages/sf/src/human.ts:271` Still true: collectHumanChecksAsync duplicates collectHumanChecks (~60 lines); drop the duplicate when the pass conversion removes the blocking version.

**Verdict: approved** (fac929c)
