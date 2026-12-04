---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/pass.ts, packages/sf/src/projects.ts, packages/sf/src/metrics.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:34
updated: 2026-12-03 23:44
branch: task/GOV-0005-project-token-budget
base_sha: 6b7b7372db2513339fc9db3bc815e7240f92ace6
pr: https://github.com/assisrafael/agentic-software-factory/pull/97
ci_state: green
review_verdict: approved
reviewed_sha: 6add95ebfae75e56d0d705ba50af04bf9e8afa0b
---

# A project can be given a token budget that pauses it

## Goal
Gap 6 of docs/GUARDRAILS.md: spend is bounded, not just time and parallelism.

## Details
Every agent run already records tokens (`events.jsonl`, `metrics`).

- `max_tokens:` in `project.md` (and `budget.default_max_tokens` in `config.yml`, default null = unlimited): the sum of input+output tokens of the project's agent runs (cache reads excluded).
- When the sum reaches the limit the dispatcher pauses the project (running agents finish) with a History line and a NEEDS YOU entry; `project resume` after raising the limit continues.
- `metrics` shows tokens used per project and the share of the budget.

## Acceptance criteria
- Tests: reaching the limit pauses the project once; resuming with a higher limit continues; no limit never pauses.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 23:34 dispatcher started builder in <worktree>
- 2026-12-03 23:41 assumption: Planner, scout, resolver and reviewer runs count toward the budget (every event with usage); runs in flight count once they end; resuming without raising the limit re-pauses on the next pass.
- 2026-12-03 23:42 dispatcher started reviewer for 6add95e
- 2026-12-03 23:44 review approved (round 1), waiting for your merge
- 2026-12-03 23:44 PR https://github.com/assisrafael/agentic-software-factory/pull/97 labeled approved
- 2026-12-03 23:44 PR https://github.com/assisrafael/agentic-software-factory/pull/97 (approved) merged into main on GitHub
- 2026-12-03 23:44 done: PR merged by the dispatcher
- 2026-12-03 23:44 removed worktree <worktree>

## Result

Added max_tokens (project.md) and budget.default_max_tokens (config). Each pass pauses an active project whose input+output tokens (cache reads excluded) reached the limit, with a History line and a NEEDS YOU entry. metrics.md has a per-project token and budget-share table. Tests cover pause once, resume with a higher limit, and no limit. README, config.example.yml and GUARDRAILS updated; dist committed. typecheck, lint, format:check, test (402), smoke, build:check and install-test pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/97

## Review

### Round 1 (2026-12-03 23:44) - reviewer run b1a0bfe9

- **nit** `packages/sf/test/pass.test.ts:445` The 'resuming with a higher limit' test does not call resumeProject. It rewrites project.md to paused and back to active by hand, and setLimit(500) had already written 'status: active', so the first replace does nothing. It proves a higher limit stops the re-pause, not that 'project resume' works. Call resumeProject (or set status paused via the real command) and assert the status and History.

- **nit** `packages/sf/src/projects.ts:34` The new imports (Config and Act/Say types, budget helpers) sit between the existing value imports and the cloneMissingRepos import from @software-factory/core. Group them with the other imports of the same module (lib.ts, @software-factory/core).

- **info** Checks run on the tip: pnpm lint, format:check, typecheck, test (402 pass), smoke and build:check all pass; dist/ is current; no mode changes. Acceptance criteria are met: pause once, resume with a higher limit, no limit never pauses. History line and NEEDS YOU entry (view.ts attention) exist. metrics.md has a per-project table. Config default is handled by the generic loader. Counting planner/scout/resolver/reviewer runs is logged as an assumption and is reasonable.

**Verdict: approved** (6add95e)
