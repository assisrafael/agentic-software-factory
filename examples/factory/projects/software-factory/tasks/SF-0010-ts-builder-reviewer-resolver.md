---
status: review
repo: /root/workspace
depends_on: [SF-0007]
touches: [packages/sf/src/agents/builder.mjs, packages/sf/src/agents/reviewer.mjs, packages/sf/src/agents/resolver.mjs, packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts]
started: 2026-12-02 10:51
updated: 2026-12-02 10:53
pr: https://github.com/assisrafael/agentic-software-factory/pull/13
branch: task/SF-0010-ts-builder-reviewer-resolver
worktree: /root/.worktrees/SF-0010-ts-builder-reviewer-resolver
base_sha: c0757963bea9add1662398f0f0c6df4e0a7b16d7
review_verdict: approved
reviewed_sha: 120639dff113554ee37b2ce736a628312d041242
---

# Convert the builder, reviewer and resolver agents to TypeScript

## Goal
The remaining three agents are TypeScript.

## Details
Convert the three modules, keep behavior and prompts. Unit-test the pure parts (worktree path and branch naming, review verdict handling, retry decisions) against temp git repos where needed.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-02 10:51 dispatcher started builder in /root/.worktrees/SF-0010-ts-builder-reviewer-resolver
- 2026-12-02 10:53 builder: converted builder/reviewer/resolver to TypeScript, added test/agents.test.ts, rebuilt dist; typecheck, test, build pass. Assumption: AgentRecord in lib.ts now declares started/out/log/sha/tip. PR opened.
- 2026-12-02 10:53 dispatcher started reviewer for 120639d
- 2026-12-02 10:53 review approved (round 1), waiting for your merge
- 2026-12-02 10:53 PR https://github.com/assisrafael/agentic-software-factory/pull/13 labeled approved
- 2026-12-02T11:01:43Z resolver: merged main; build.mjs combined main's entries ext map with TS agents set, merge.mjs imports resolver.ts plus main's STATE, README lists overlap.ts, metrics.ts, run.ts; dist rebuilt, tests/typecheck pass

## Review

### Round 1 (2026-12-02 10:53) - approved

- Checks: `pnpm typecheck` clean; `pnpm test` 48 pass, 0 fail; `pnpm build:check` clean (dist matches source, `git status` clean afterwards). `dist/` is committed.
- Acceptance criteria met: builder, reviewer and resolver are `.ts`; importers (`pass.mjs`, `merge.mjs`, `dispatch.mjs`) and `build.mjs` updated; new `test/agents.test.ts` covers worktree naming, review outcome and builder retry decisions.
- nit: `packages/sf/src/agents/builder.ts` (recoverFailures): the fallback `{ kind: 'none' }` became `{ kind: 'error', message: '' }`. Behavior is the same (neither is retryable or `limit`), but it is a small semantic change; fine.
- nit: `dist/watch.mjs` has a large diff (+387/-195) unrelated to these agents; it is just stale dist being regenerated, and `build:check` confirms it is current.
- nit: several `catch (e: any)` in reviewer.ts/resolver.ts; `unknown` with a narrowing helper would be cleaner.
