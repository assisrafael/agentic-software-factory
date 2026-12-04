---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/82
repo: .
depends_on: []
touches: [packages/sf/src/selfupdate.ts, packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/test/]
started: 2026-12-03 17:35
updated: 2026-12-03 17:43
branch: task/RVW-0007-self-update-health-check
base_sha: 058ebd1bca71ff03f0d63d981921645f42fde128
ci_state: green
review_verdict: approved
reviewed_sha: a099a2752045fb0165a0bed0724aa1265874732d
rework_round: 1
rework_reason: review
---

# A self-update that lands on broken code is noticed

## Goal
If the dispatcher restarts onto a dist/ that crashes at startup, the person is told instead of finding no dispatcher.

## Details
Review finding: `createUpdater` re-executes the dispatcher and exits; if the new code fails at import or startup nothing is running and nothing says why (the old process is gone, no rollback is possible for committed `dist/`).

- Before restarting, write `.dispatcher/restart.json` ({ from, to, at }). The new dispatcher removes it after its first successful pass.
- `status`, the sidebar and the watch view show "restart pending/failed" when the file is older than 2 minutes and no live dispatcher holds the lock, with the last 5 lines of `dispatcher.log`.
- The self-update never restarts again while `restart.json` is present and unconfirmed (no restart loop).

## Acceptance criteria
- Tests (injected deps) for: confirmed restart (file removed), failed restart (status reports it with the log tail), and no second restart while unconfirmed.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:31 dispatcher started builder in <worktree>
- 2026-12-03 17:50 implemented restart.json marker, failure report in status/sidebar/watch, no-loop guard; PR opened. Assumption: unparseable marker counts as stale at once.
- 2026-12-03 17:34 dispatcher started reviewer for eb58510
- 2026-12-03 17:35 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 17:35 dispatcher started builder in <worktree>
- 2026-12-03 17:50 rework round 1: README documents restart.json and the restart-failed line; marker write atomic, write failure logged and restart continues; status log tail stripped of control chars; comment on confirmRestart.
- 2026-12-03 17:40 dispatcher started reviewer for 8107c1d
- 2026-12-03 17:41 review approved (round 2), waiting for your merge
- 2026-12-03 17:41 PR https://github.com/assisrafael/agentic-software-factory/pull/82 labeled approved
- 2026-12-03 17:41 merged main cleanly and pushed task/RVW-0007-self-update-health-check to PR https://github.com/assisrafael/agentic-software-factory/pull/82; packages/sf/README.md changed on both sides, so the new tip gets a new review
- 2026-12-03 17:41 dispatcher started reviewer for a099a27
- 2026-12-03 17:42 review approved (round 2), waiting for your merge
- 2026-12-03 17:42 PR https://github.com/assisrafael/agentic-software-factory/pull/82 labeled approved
- 2026-12-03 17:43 PR https://github.com/assisrafael/agentic-software-factory/pull/82 (approved) merged into main on GitHub
- 2026-12-03 17:43 done: PR merged by the dispatcher
- 2026-12-03 17:44 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:34) - changes_requested

Checks (run in the task worktree at eb58510): `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (304 pass, 0 fail), `pnpm smoke` and `pnpm build:check` all pass; `dist/` is current and `git status` was clean. The three required tests exist (confirmed restart, failed restart with log tail, no second restart) and the implementation otherwise meets the Goal and Details.

- **must-fix** `packages/sf/README.md` ("The dispatcher", Self-restart paragraph, line ~112; also the `status` / NEEDS YOU descriptions): not updated. `packages/sf/CLAUDE.md` says "Keep the README in sync with behavior changes". The change adds `.dispatcher/restart.json` ({from, to, at}), a no-second-restart guard while it is unconfirmed, and a "restart failed" line (with the last 5 log lines) in `status`, the sidebar and the watch view once the file is older than 2 minutes with no live dispatcher. None of it is documented. Add a short paragraph to Self-restart and mention it under NEEDS YOU.
- **nit** `packages/sf/src/selfupdate.ts:~145` (`writeRestartMark`) and `:~196` call in `step()`: if the marker write throws (disk full, permissions) the exception escapes `updater.step()`, which is outside `guardedPass`, and crashes the dispatcher at the moment it was about to restart. Catch it, log `self-update: cannot write restart.json: ...` and either continue restarting or stay on the old code.
- **nit** `packages/sf/src/dispatch.ts:146`: the `status` command prints the `dispatcher.log` tail raw. The view path runs it through `clean()`, but here control characters in the log would reach the terminal. Strip them as `view.ts` does.
- **nit** `packages/sf/src/dispatch.ts:~309`: the marker is also removed by `once` and by a dispatcher that did not just restart. This is harmless, but the comment could say so.
- **nit** `packages/sf/src/selfupdate.ts:~143`: `writeRestartMark` is not atomic (plain `writeFileSync`). It is safe today because the lock is held while writing, and an unparseable marker counts as stale at once (assumption logged by the builder), but a temp file plus rename would remove the doubt.

### Round 2 (2026-12-03 17:40) - approved

Checks (run in the task worktree at 8107c1d): `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (304 pass, 0 fail), `pnpm build:check` and `pnpm smoke` ("smoke test passed") all pass; `dist/` is current, no mode changes in `git diff --summary`, `git status` clean. The task's own files are the only ones touched, within the declared `touches`.

Round 1 findings, all resolved:
- README (`packages/sf/README.md` Self-restart paragraph and NEEDS YOU bullet) now documents `restart.json`, the no-second-restart guard and the "restart failed" line with the log tail.
- `selfupdate.ts` `step()`: a failing marker write is caught and logged, and the restart continues.
- `selfupdate.ts` `writeRestartMark`: temp file plus rename.
- `selfupdate.ts` `restartFailure`: log tail stripped of control characters, so `status` no longer prints them raw.
- `dispatch.ts:309`: comment explains the marker removal in `once` and on a dispatcher that did not just restart.

The three required tests (confirmed restart, failed restart with log tail, no second restart) are present and pass.

- **nit** `packages/sf/src/selfupdate.ts` (`restartPending` / `step()`): a stale marker left by a crashed restart blocks self-update for as long as it exists. This is by design (no restart loop), and the person's next `/sf:dispatcher:start` clears it after its first good pass, so no change needed.

### Round 2 (2026-12-03 17:41) - approved

Re-review of tip a099a27 (merge of main into the branch, after 8107c1d was approved). `packages/sf/README.md` had changed on both sides; the merge is clean and the README keeps both the Self-restart paragraph with `restart.json` and the NEEDS YOU bullet. `git diff origin/main...HEAD` touches only the task's files (README, `dist/`, `dispatch.ts`, `selfupdate.ts`, `view.ts`, `selfupdate.test.ts`), within the declared `touches` plus the README. origin/main is not ahead of the tip.

Checks (run in the task worktree at a099a27): `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (304 pass, 0 fail), `pnpm build:check` and `pnpm smoke` ("smoke test passed") all pass; `dist/` is current, no mode changes in `git diff --summary`, `git status` clean.

The acceptance criteria are met (confirmed restart, failed restart with log tail and no second restart are tested; the round 1 findings stay resolved). No new findings.
