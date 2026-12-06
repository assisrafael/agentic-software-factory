---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0013]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/commands/dispatcher/, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 21:43
updated: 2026-12-04 21:50
branch: task/FHD-0014-dispatch-start-and-restart-commands-slash-comman
base_sha: cea82adee23009d04ce75b1d20c1f719b59e656d
pr: https://github.com/assisrafael/agentic-software-factory/pull/130
ci_state: green
review_verdict: approved
reviewed_sha: 53ee161a322975769c134b16ca5d365c8256b251
done_via: merged_by_dispatcher
---

# dispatch start and restart commands; slash commands call them (W7, M8)

## Goal
Starting and restarting the dispatcher are commands, not shell scripts composed by an agent. Findings W7, M8.

## Details
`/sf:dispatcher:restart` makes the agent poll `status` every 2 s for 30 s (`commands/dispatcher/restart.md:12`); `/sf:dispatcher:start` composes `setsid nohup ...` (`start.md:12`). `view.mjs start` already starts the dispatcher (`view.ts:583`). Add `dispatch.mjs start` (detached, returns at once, prints the pid or "already running") and `dispatch.mjs restart [--wait 30]` (stop, wait for the lock to free, start, confirm by heartbeat; exit non-zero on failure). Running agents keep going, as the restart command documents. Reduce both command files to calling these. README lists them.

## Acceptance criteria
- Tests for start when already running, restart with a fake dispatcher, and the exit codes.
- Command files no longer contain polling loops. All repo checks pass.

## Log

- 2026-12-04 21:43 dispatcher started builder in <worktree>
- 2026-12-04 21:46 assumption: start does not run dry-run itself (start.md still does); restart confirms the new process for max(wait,5) s
- 2026-12-04 21:47 dispatcher started reviewer for 53ee161
- 2026-12-04 21:49 review approved (round 1), merging
- 2026-12-04 21:49 PR https://github.com/assisrafael/agentic-software-factory/pull/130 labeled approved
- 2026-12-04 21:50 PR https://github.com/assisrafael/agentic-software-factory/pull/130 (approved) merged into main on GitHub
- 2026-12-04 21:50 done: PR merged by the dispatcher
- 2026-12-04 21:50 removed worktree <worktree>

## Result

Added dispatch.mjs start (detached, pid or 'already running') and restart [--wait 30] (stop, wait for lock, start, heartbeat confirm; exit 1 on failure, 2 on bad --wait). Slash commands now just call them; README lists them. New test/dispatch-start.test.ts (already running, fake dispatcher restart, exit codes). typecheck, lint, format, test (556 pass), build:check, smoke, install-test all pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/130

## Review

### Round 1 (2026-12-04 21:49) - reviewer run 7b836255

- **nit** `packages/sf/src/dispatch.ts:186` restartDispatcher re-reads BEAT and checks HEARTBEAT_FRESH_S, but lockHolder() (line 72-86) already returns null unless the heartbeat is fresh, so beatOk is redundant; h.pid === pid would be enough.

- **info** Checks run on 53ee161: typecheck, lint, format:check, test (556 pass), build:check, smoke, install-test all pass; git status clean. Command files no longer poll; README and COMMANDS table list start/restart; tests cover already running, fake-dispatcher restart, stubborn old dispatcher (exit 1), bad --wait (exit 2), restart with nothing running.

**Verdict: approved** (53ee161)
