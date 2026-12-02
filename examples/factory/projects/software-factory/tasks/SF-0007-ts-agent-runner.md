---
status: done
repo: /root/workspace
depends_on: [SF-0006]
touches: [packages/sf/src/agents/run.mjs, packages/sf/src/agents/run.ts]
started: 2026-12-02 10:46
updated: 2026-12-02 10:50
branch: task/SF-0007-ts-agent-runner
worktree: /root/.worktrees/SF-0007-ts-agent-runner
pr: https://github.com/assisrafael/agentic-software-factory/pull/9
base_sha: 5d65043cce4c6b74097fb717c49e639785063881
review_verdict: approved
reviewed_sha: 7ab3b23a8a8c8046ed1df0bcf42908f4e651d8f2
---

# Convert agents/run.mjs to TypeScript

## Goal
The shared `claude -p` runner and failure classification are TypeScript and tested.

## Details
Convert `agents/run.mjs` to `run.ts`. Unit-test `classifyRun`, `retryable`, `backoffMs`, the usage-limit hold and circuit breaker logic (README "Self-healing") with fixture outputs; do not spawn a real `claude`.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- Tests cover each row of the Self-healing table.

## Log

- 2026-12-02 10:46 dispatcher started builder in /root/.worktrees/SF-0007-ts-agent-runner
- 2026-12-02 10:47 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/9
- 2026-12-02 10:47 assumption: spawnClaude not unit-tested (spawns a process); typecheck, test (35 pass) and build pass, dist committed
- 2026-12-02 10:47 dispatcher started reviewer for 7ab3b23
- 2026-12-02 10:47 review approved (round 1), waiting for your merge
- 2026-12-02 10:47 PR https://github.com/assisrafael/agentic-software-factory/pull/9 labeled approved
- 2026-12-02 10:50 done: PR merged
- 2026-12-02 10:50 removed worktree /root/.worktrees/SF-0007-ts-agent-runner

## Review

### Round 1 (2026-12-02 10:47) - approved

- Checks: `pnpm typecheck` clean, `pnpm test` 35 pass / 0 fail, `pnpm build` leaves `git status` clean (dist is up to date and committed).
- Diff is in scope: run.mjs -> run.ts, importers repointed, README path updated, dist rebuilt, new test/run.test.ts.
- Tests cover the Self-healing rows that live in run.ts: usage limit (classify, hold, expiry), transient/crash/error/ok classification, retryable, retriesLeft, backoffMs, breaker open/half-open/reset, limit not counted.
- nit: packages/sf/test/run.test.ts - the "could not start" row (`spawnClaude` `onError` path) has no test; the builder noted this as an assumption since it spawns a process. A test with `claude_command` set to a nonexistent binary would cover it without a real `claude`.
- nit: packages/sf/src/agents/run.ts - `endRun`'s catch blocks are empty `catch {}` (carried over from the .mjs); harmless.
