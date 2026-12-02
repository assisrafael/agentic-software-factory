---
status: done
repo: /root/workspace
depends_on: [SF-0011, SF-0035]
touches: [packages/sf/src/wake.mjs, packages/sf/src/wake.ts, packages/sf/src/dispatch.mjs, packages/sf/src/dispatch.ts, packages/sf/test/wake.test.mjs, packages/sf/test/wake.test.ts]
started: 2026-12-02 15:11
updated: 2026-12-02 16:10
pr: https://github.com/assisrafael/agentic-software-factory/pull/20
branch: task/SF-0040-event-driven-wake
worktree: /root/.worktrees/SF-0040-event-driven-wake
base_sha: 8b483051faca3c4a27769326a7c3aeb114920a17
review_verdict: approved
reviewed_sha: 90ac12b09aaf6e2016a96964a7349be825a1c73a
---

# Event-driven wake for the dispatcher's sleep

## Goal
The dispatcher's sleep between passes ends in milliseconds when something relevant happens, using timers and event listeners, with a coarse interval kept only as a safety net.

## Details
SF-0035 made the sleep end when any agent finishes, but `sleepUntil` still polls: it wakes every 15 seconds, checks `agentsReady()`, the stop file and the config stamp, and sleeps again, so a finished agent can wait up to 15 seconds. Replace the polling loop with one `Promise.race` over these sources:
- the pass deadline (`setTimeout` until `poll_interval_minutes` elapse);
- `fs.watch` on the stop file, `config.yml` and the agent record folders (`.dispatcher/<kind>/`), debounced, so a stop, a config change or a record change wakes it at once;
- `exit` events of agents the dispatcher started itself, when it is still their parent;
- a 15-second interval that stays as the safety net: it writes the heartbeat (other containers need it) and checks the pids of orphaned agents, the ones started by a previous dispatcher, because Node cannot wait on a process it did not start.

Why the interval and the pid check stay: `fs.watch` is unreliable on bind mounts and shared volumes, and the stop request must still work from another container. The result must degrade to today's behavior wherever events do not arrive. Always close watchers and clear timers when the sleep ends, so nothing leaks between passes. Keep the `sleepUntil(end, { beat, shouldWake, ... })` contract callers rely on, or update its callers and tests in the same change.

## Acceptance criteria
- Tests with `node:test` show: a stop file, a config edit and an agent record whose process exits each end the sleep in under 200 ms with watchers working; with watchers disabled (simulated), the same cases still end it within one safety-net step; with live agents and no events it sleeps to the deadline and keeps writing the heartbeat.
- No watcher or timer remains after the sleep returns (verified in a test, for example by the process exiting cleanly).
- The dispatcher's other behavior is unchanged: `status`, `dry-run` and `stop` work, and `run` still exits when no task is open.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

## Log

- 2026-12-02 11:34 dispatcher started builder in /root/.worktrees/SF-0040-event-driven-wake
- 2026-12-02 11:35 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10pm (UTC)); back to todo, new agents wait until 15:11 UTC
- 2026-12-02 15:11 dispatcher started builder in /root/.worktrees/SF-0040-event-driven-wake
- 2026-12-02 15:20 builder: implementation in PR #20 (fs.watch + exit events + 15 s safety net); typecheck, test (89) and build pass; status review
- 2026-12-02 15:11 dispatcher started reviewer for 90ac12b
- 2026-12-02 15:12 review approved (round 1), waiting for your merge
- 2026-12-02 15:12 PR https://github.com/assisrafael/agentic-software-factory/pull/20 labeled approved
- 2026-12-02 16:10 done: PR merged
- 2026-12-02 16:10 removed worktree /root/.worktrees/SF-0040-event-driven-wake

## Review

### Round 1 (2026-12-02 15:11) - approved
- Checks: `pnpm typecheck` clean, `pnpm test` 89/89 pass, `pnpm build:check` clean (dist committed and current). `git status` clean.
- Acceptance criteria met: stop file, config edit and record exit wake in <200 ms with watchers; with watchers off they wake within one safety-net step; live agents sleep to the deadline with heartbeat; cleanup test checks no listener or active resource remains.
- nit: `packages/sf/src/dispatch.ts` watches the whole `.dispatcher/` folder, so each 15 s heartbeat write fires an event and an extra `shouldWake()` check. Harmless, but watching only the stop file's name (or filtering by filename) would avoid it.
- nit: `packages/sf/test/wake.test.ts` the "agent record exits" case emits `agentExits` by hand instead of going through `spawnClaude`, so the wiring in `agents/run.ts` is not covered by a test.
- nit: task `touches` lists `.mjs` files and `dispatch.ts` but the change also edits `agents/run.ts` and the README; not a conflict, just an incomplete footprint.
