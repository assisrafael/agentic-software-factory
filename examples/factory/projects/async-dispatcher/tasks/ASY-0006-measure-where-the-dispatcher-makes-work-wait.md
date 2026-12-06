---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/agents/repocmds.ts, packages/sf/src/human.ts, packages/sf/src/agents/builder.ts, packages/sf/src/selfupdate.ts, packages/sf/src/pass.ts, packages/meta/src/]
started: 2026-12-05 14:51
updated: 2026-12-05 15:10
branch: task/ASY-0006-measure-where-the-dispatcher-makes-work-wait
base_sha: d25d90d1128fd9d3eb775457faf3e20c3178f9bc
pr: https://github.com/assisrafael/agentic-software-factory/pull/168
ci_seen: 4573e1ce3acc428a49cffc01ebb6bbc5a2382c71
ci_state: green
review_verdict: approved
reviewed_sha: 4573e1ce3acc428a49cffc01ebb6bbc5a2382c71
conflict_round: 1
done_via: merged_by_dispatcher
---

# Measure where the dispatcher makes work wait

## Goal
We can see, from real data, whether a slow command on one task makes other tasks wait, and which kinds of command cause it, so the choice of design for the dispatcher rests on numbers.

## Details
- Every command the dispatcher runs (git, gh, setup commands) is timed and recorded with the task it was for and its outcome. Every pass records when it started and ended.
- A report answers: for each pass, how long each task waited behind other tasks' commands; the slowest commands by kind (gh, git push, merge, setup commands); the longest time without a heartbeat; and the gap between an agent finishing and the next agent starting, with the free slots at that time.
- Nothing about how the dispatcher works changes, and the timing must cost almost nothing.
- Out of scope: any change to the pass, queues or async work. That is decided after reading the report (ASY-0005).

## Acceptance criteria
- After a few hours of normal running, the report shows the figures above for real passes.
- A pass with a deliberately slow command shows the wait it caused to the other tasks in that pass.
- Dispatcher behavior and the existing tests are unchanged.


## Implementation notes
The runner every command goes through is `run()` in `lib.ts`; the call sites in `repocmds.ts`, `human.ts`, `agents/builder.ts` and `selfupdate.ts` bypass it and need the same timing (see "Also synchronous" in `measurements.md`, and "Smallest first step of (a)" in `design.md`). Events go to `events.jsonl`; the report fits `packages/meta`.

## Log

- 2026-12-05 11:51 dispatcher started builder in <worktree>
- 2026-12-05 11:56 builder hit the usage limit (You've hit your 5-hour limit · resets 2:50pm (UTC)); back to todo, new agents wait until 14:51 UTC
- 2026-12-05 14:51 dispatcher started builder in <worktree>
- 2026-12-05 14:59 decision: cmd events are written only when the live dispatcher runs (heartbeat enabled), so dry runs and CLI commands stay free of side effects; the existing dry-run test requires it
- 2026-12-05 14:59 decision: Heartbeat gap counts only in-process stretches; calls covered by the helper process are excluded
- 2026-12-05 15:00 dispatcher pushed task/ASY-0006-measure-where-the-dispatcher-makes-work-wait and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/168
- 2026-12-05 15:02 dispatcher started reviewer for d496be7
- 2026-12-05 15:02 Not verified on real multi-hour data (builder says so too): the dispatcher must be restarted to record cmd/pass events; the first criterion needs a look at the report after a few hours.
- 2026-12-05 15:02 review approved (round 1), merging
- 2026-12-05 15:02 PR https://github.com/assisrafael/agentic-software-factory/pull/168 labeled approved
- 2026-12-05 15:02 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 15:06 Only conflict was generated packages/sf/dist/.src-hash: took ours, ran pnpm build, staged dist. Typecheck, lint and 644 tests pass.
- 2026-12-05 15:06 conflicts resolved at 4573e1c; the new tip gets a new review
- 2026-12-05 15:06 pushed task/ASY-0006-measure-where-the-dispatcher-makes-work-wait to PR https://github.com/assisrafael/agentic-software-factory/pull/168
- 2026-12-05 15:07 pushed task/ASY-0006-measure-where-the-dispatcher-makes-work-wait: GitHub had d496be7, the tip is 4573e1c
- 2026-12-05 15:09 dispatcher started reviewer for 4573e1c
- 2026-12-05 15:10 Round 2: tip 4573e1c is d496be7 plus a clean merge of main (#162, sidebar open counts). Files from #162 are identical to main's b1fc47d; the task's own changes are unchanged since round 1 (approved). dist rebuilt by the resolver as expected.
- 2026-12-05 15:10 review approved (round 1), merging
- 2026-12-05 15:10 PR https://github.com/assisrafael/agentic-software-factory/pull/168 labeled approved
- 2026-12-05 15:10 PR https://github.com/assisrafael/agentic-software-factory/pull/168 (approved) merged into main on GitHub
- 2026-12-05 15:10 done: PR merged by the dispatcher
- 2026-12-05 15:10 removed worktree <worktree>

## Result

Added timing with no change to dispatcher behavior. lib.ts: timed() records a `cmd` event (kind, ms, ok, task, pass) for every run() call (git, gh), setup/fixup commands (repocmds.ts), human checks (human.ts) and the self-update build (dispatch.ts); setCmdTask() tags the task per loop in pass.ts, merge.ts, builder.ts, reviewer.ts, human.ts. beginPass/endPass write a `pass` event (start, end, free slots, longest heartbeat gap). New meta `waits` report (packages/meta, src/waits/compute.ts + commands/waits.ts, with tests): longest passes, per-pass wait behind other tasks' commands, commands by kind (p95/max), slowest commands, longest heartbeat gap, agent finish-to-next-start gaps with free slots. Events documented in docs/FIELDS.md and the meta README. Checks: typecheck, lint, format:check, test (642 pass), build:check, smoke, install-test all pass. Not verified on real multi-hour data: the dispatcher must be restarted to record events.

## Review

### Round 1 (2026-12-05 15:02) - reviewer run 63d16776

- **nit** `packages/meta/src/waits/compute.ts:78` A task's wait is measured only from the pass start to its first command. A task that runs commands in several phases (merge, then reviewer start, then builder start) is only charged for the wait before the first phase, so waits behind other tasks' commands in later phases are not shown. The notes in the report say so, so it is an accepted limit; consider charging the gap before each of the task's commands if the report proves too coarse for ASY-0005.

- **nit** `packages/sf/src/lib.ts:301` Heartbeat gap only grows when a beat is written, so the last stretch of a pass (after the final beat, until endPass) is not counted, and a short (<30 s timeout) call is only counted at the next beat. A long final command could be missed. Cheap fix: call writeBeat-style gap update in endPass. Not blocking: the heartbeat figure is documented as in-process only.

- **info** Checked: timing is gated on beatEnabled so dry runs and CLI commands write nothing; event() swallows write errors so timed() cannot throw from its finally; every run() call, setup/fixup, human check and the self-update build go through timed(); cmd/pass events are documented in FIELDS.md and EVENT_SPECS; the report tests cover the slow-command wait (A's 5 s merge shows as B's wait), hand-off gap with free slots, kinds and heartbeat. Dist changes are the expected hook-built output. No scope creep and no change to pass behavior.

**Verdict: approved** (d496be7)

### Round 2 (2026-12-05 15:10) - reviewer run e4915795

**Verdict: approved** (4573e1c)
