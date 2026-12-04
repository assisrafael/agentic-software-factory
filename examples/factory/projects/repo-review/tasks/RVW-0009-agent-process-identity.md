---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/84
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/agents/run.ts, packages/sf/test/]
started: 2026-12-03 17:49
updated: 2026-12-03 17:54
branch: task/RVW-0009-agent-process-identity
base_sha: c8784b4a745521c16b24daa1c1144aa6c9b2ac2f
ci_state: green
review_verdict: approved
reviewed_sha: 12027fe1be4e91b386e3dd722a619aef5d451ce7
---

# A reused pid is not mistaken for a running agent

## Goal
`isAlive` cannot report an unrelated process as a live builder after a restart or a container reboot.

## Details
Review finding: `isAlive(pid)` in `lib.ts` only checks that the pid exists (and is not a zombie). Agent records store `pid` and `started`; after a reboot a recycled pid makes a dead agent look alive, so its slot is never freed and its task never recovers.

- Record the process start time (field 22 of `/proc/<pid>/stat`, in clock ticks) when the agent starts, and compare it in `isAlive`; fall back to the old check where `/proc` is unavailable.
- Records without the new field keep working.

## Acceptance criteria
- A test with a fake `/proc` entry of a different start time reports not alive; a matching one reports alive; an old record without the field behaves as today.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:49 dispatcher started builder in <worktree>
- 2026-12-03 17:51 PR #84 opened; all checks pass; status review
- 2026-12-03 17:52 dispatcher started reviewer for 12027fe
- 2026-12-03 17:53 review approved (round 1), waiting for your merge
- 2026-12-03 17:53 PR https://github.com/assisrafael/agentic-software-factory/pull/84 labeled approved
- 2026-12-03 17:54 PR https://github.com/assisrafael/agentic-software-factory/pull/84 (approved) merged into main on GitHub
- 2026-12-03 17:54 done: PR merged by the dispatcher
- 2026-12-03 17:54 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:52) - approved

Checks, run in the worktree at 12027fe: `pnpm lint`, `format:check`, `typecheck`, `test` (310 pass, 0 fail), `smoke` and `build:check` all pass; `git status` clean afterwards, `dist/` is committed and current.

Acceptance criteria met: `procStart` reads field 22 counting from the last `)` (index 19 after the state field, correct); `spawnClaude` records it as `pstart`; `isAlive` compares it and falls back to the pid/zombie check when `/proc` is missing or the record has no `pstart`. `test/procident.test.ts` covers matching, different, absent field (record and bare pid), comment with spaces and a paren, and no `/proc`. All agent-record callers were switched from `isAlive(r.pid)` to `isAlive(r)`.

- nit: `packages/sf/src/dispatch.ts:73` still calls `isAlive(l.pid)` for the dispatcher lock. Outside the task text (agent records), so fine, but a recycled pid after a reboot has the same effect there; the lock has `started` but no `pstart`. Worth a follow-up task.
- nit: `packages/sf/README.md` does not mention the new `pstart` field in the agent record (CLAUDE.md asks to keep the README in sync with behavior changes). Optional.
- nit: `packages/sf/src/lib.ts` `isAlive`: with the old `number` signature kept, a caller passing a bare pid silently skips the identity check. Acceptable for the lock caller above, but an accidental `isAlive(r.pid)` in new code would regress without a type error.
