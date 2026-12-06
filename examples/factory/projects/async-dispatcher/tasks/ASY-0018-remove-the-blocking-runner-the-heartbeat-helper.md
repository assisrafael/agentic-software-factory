---
status: done
repo: .
depends_on: [ASY-0017-async-pass-and-dispatcher-loop-stop-requests-and]
touches: [packages/sf/src/lib.ts, packages/sf/src/ci.ts, packages/sf/src/merge.ts, packages/sf/src/selfupdate.ts, packages/sf/src/dispatch.ts, packages/sf/README.md, packages/sf/CLAUDE.md, packages/sf/test/]
started: 2026-12-06 05:40
updated: 2026-12-06 06:26
branch: task/ASY-0018-remove-the-blocking-runner-the-heartbeat-helper
base_sha: c2af8d454a27756cf873329f33c10050f649c1c0
pr: https://github.com/assisrafael/agentic-software-factory/pull/215
ci_seen: 491c171fdd15cedb9d3cbe592dbed960d304c0a3
ci_state: green
review_verdict: approved
reviewed_sha: fc28d2c9f0fc607b287d2eedcb064be262125b87
conflict_round: 1
done_via: merged_by_dispatcher
---

# Remove the blocking runner, the heartbeat helper process and the sync twins

## Goal
No blocking external call remains in the dispatcher, and the helper process that kept the heartbeat alive is gone, so there is one way to run a command.

## Details
The old blocking versions and the heartbeat helper are removed; the new versions take their names. The documentation says every external command is awaited. Commands that are not part of the dispatcher (CLIs run by people or agents) may keep running synchronously. Out of scope: anything that changes behaviour.

## Acceptance criteria
- A search of the dispatcher's code finds no blocking process call outside the CLI-only commands.
- The recorded-order test and all existing tests pass.
- With a slow fake command, no helper process is started and the heartbeat is still fresh.
- The README and plugin conventions describe the single non-blocking runner.

## Implementation notes
Delete run's sync body, withHeartbeat, HELPER, aroundBuild and the Async suffixes; check with grep -n "execFileSync\|spawnSync\|execSync" packages/sf/src. CLI-only files (doctor.ts, init.ts, prune.ts, taskshow.ts, view.ts) may keep sync calls if not on the pass path.

## Log

- 2026-12-06 05:40 dispatcher started builder in <worktree>
- 2026-12-06 06:12 decision: Blocking calls remain only in src/cli-sync.ts (new, CLI-only: prune, lint, task show, trace, task cancel/push, and the status/graph/sidebar read models via overlap's sync driver) and doctor.ts; the dispatcher's pass awaits everything.
- 2026-12-06 06:12 decision: overlap.ts git reads are written once as generators; the dispatcher drives them with the awaited runner, the sync read models (phaseOf, status, sidebar waitsFor) with cli-sync helpers. The pass writes graph.json from awaited holds.
- 2026-12-06 06:12 decision: Made feedback.ts, computeQueues, finish, collectResolvers, releaseTask and taskAction async (they still blocked in the pass or CLI); selectFeedback awaits trusted(); test files async-twins-* renamed awaited-* and their sync-vs-async comparisons replaced by direct assertions.
- 2026-12-06 06:12 dispatcher pushed task/ASY-0018-remove-the-blocking-runner-the-heartbeat-helper and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/215
- 2026-12-06 06:14 dispatcher started reviewer for 491c171
- 2026-12-06 06:15 Checked: grep for execFileSync|spawnSync|execSync finds only cli-sync.ts, doctor.ts and a message string in agents/repocmds.ts; pass.ts/dispatch loop awaits step(), build, graph write; ran heartbeat, awaited-runner and awaited-sequence tests: 12 pass. README, CLAUDE.md and rules describe the single runner. No scope creep found.
- 2026-12-06 06:15 review approved (round 1), merging
- 2026-12-06 06:15 PR https://github.com/assisrafael/agentic-software-factory/pull/215 labeled approved
- 2026-12-06 06:15 PR https://github.com/assisrafael/agentic-software-factory/pull/215 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 06:15 merging the base branch conflicted in packages/sf/dist/.src-hash, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs, packages/sf/src/view.ts; started a resolver (round 1 of 5)
- 2026-12-06 06:23 view.ts: kept the task's awaited taskAction and added main's 'usage' command (saveUsage). dist/* (.src-hash, view.mjs, watch.mjs): took ours then regenerated with pnpm build. Tests 769/769 pass, lint and tsc clean.
- 2026-12-06 06:23 conflicts resolved at fc28d2c; the new tip gets a new review
- 2026-12-06 06:23 pushed task/ASY-0018-remove-the-blocking-runner-the-heartbeat-helper to PR https://github.com/assisrafael/agentic-software-factory/pull/215
- 2026-12-06 06:23 pushed task/ASY-0018-remove-the-blocking-runner-the-heartbeat-helper: GitHub had 491c171, the tip is fc28d2c
- 2026-12-06 06:26 dispatcher started reviewer for fc28d2c
- 2026-12-06 06:26 Round 2: fc28d2c only adds the merge of origin/main (#214 usage line: view.ts, watch.ts, hooks, tests, README). The merge resolution kept the awaited taskAction and added main's 'usage' command; no blocking call added. Blocking calls remain only in cli-sync.ts, doctor.ts and a message string in repocmds.ts. Not re-running CI-covered checks.
- 2026-12-06 06:26 review approved (round 1), merging
- 2026-12-06 06:26 PR https://github.com/assisrafael/agentic-software-factory/pull/215 labeled approved
- 2026-12-06 06:26 PR https://github.com/assisrafael/agentic-software-factory/pull/215 (approved) merged into main on GitHub
- 2026-12-06 06:26 done: PR merged by the dispatcher
- 2026-12-06 06:26 removed worktree <worktree>

## Result

Removed the blocking runner, the heartbeat helper process and the sync twins; the Async suffixes are gone (the async versions took the original names).
- lib.ts: run() is the single awaited runner. withHeartbeat, HELPER, runSync and all sync twins deleted. The heartbeat comes from the dispatcher's own timer.
- selfupdate/dispatch: the build is awaited (no aroundBuild), `updater.step()` awaited.
- Previously still blocking on the pass path, now awaited: feedback.ts, computeQueues, finish, collectResolvers, overlap footprints/blockedBy/dropGenerated, graph.json write, releaseTask/resolveNow/taskAction.
- Blocking calls remain only for CLI-only commands: new src/cli-sync.ts (prune, lint, task show, trace, task cancel/push, status/graph/sidebar read models via overlap's sync driver) and doctor.ts. grep for execFileSync|spawnSync|execSync finds only cli-sync.ts and doctor.ts (plus a message string in repocmds.ts).
- README, CLAUDE.md and rules/{common,builder,reviewer}.md describe the single non-blocking runner.
- Tests: updated for the async API; async-twins-* renamed awaited-*, sync-vs-async comparisons replaced by direct assertions; heartbeat test now checks no helper child process, ticks during a slow command and a fresh heartbeat. Recorded-order files unchanged.
Checked: pnpm typecheck, lint, format:check, build, full pnpm test (768 pass, 0 fail).

## Review

### Round 1 (2026-12-06 06:15) - reviewer run c6a6f6bd

- **nit** `packages/sf/src/lib.ts:316` Stale wording left from the helper: the maxBeatGap comment still says 'helper-covered calls excluded', and the timeout error message is still 'spawnAsync <cmd> ETIMEDOUT' (line ~466). Rename to match the single runner; check tests/repocmds.ts (which maps 'spawnSync sh ETIMEDOUT') before changing the text.

- **nit** Test temp-dir prefixes and variant names still say 'twins' / 'vasync' / 'fasync' (awaited-*.test.ts, e.g. sf-twins-merge-, seq-vasync). Cosmetic leftovers of the renamed async-twins files.

- **info** `packages/sf/src/overlap.ts:54` overlap.ts still exports ...Sync read-model variants (driveSync over shared generators). They are CLI-only (status, graph, view, phase read models), the pass uses the awaited versions, and they delegate to cli-sync.ts, so this meets the criterion; noting that these are the only remaining 'Sync' twins by name.

**Verdict: approved** (491c171)

### Round 2 (2026-12-06 06:26) - reviewer run 7ac83a0e

- **nit** `packages/sf/src/lib.ts:316` Round 1 nit still open: the maxBeatGap comment says 'helper-covered calls excluded' and the timeout message at line ~466 is still 'spawnAsync <cmd> ETIMEDOUT'. Rename to match the single runner (check tests/repocmds.ts first).

**Verdict: approved** (fc28d2c)
