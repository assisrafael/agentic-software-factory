---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/agents/run.ts, packages/sf/src/budget.ts, packages/sf/src/metrics.ts, packages/sf/src/trace.ts, packages/sf/src/view.ts, packages/sf/src/dispatch.ts, packages/sf/config.example.yml, packages/core/src/, packages/sf/test/, docs/GUARDRAILS.md, packages/sf/README.md]
started: 2026-12-04 23:29
updated: 2026-12-04 23:45
branch: task/FHD-0021-record-cost-usd-budget-max-usd-cost-command-e9-m
base_sha: 6c12fa2ba22aa2f57eebc13c0872db88cc905abd
pr: https://github.com/assisrafael/agentic-software-factory/pull/137
ci_seen: 3f1f41e143bedcccf3c7caa1bfc0dec36bc9fa84
ci_state: green
review_verdict: approved
reviewed_sha: 3f1f41e143bedcccf3c7caa1bfc0dec36bc9fa84
done_via: merged_by_dispatcher
---

# Record cost_usd, budget.max_usd, cost command (E9, M9, U10, C11)

## Goal
Cost is recorded in dollars, can limit a project, and is shown where tokens are. Findings E9, M9, U10, C11.

## Details
Evidence: across 220 builder runs, events record 118.9M input tokens including cache (cache reads 110.6M, writes 8.3M) but the budget counts only `in + out` (`budget.ts:8`, about 1-2% of volume). Every `.out.json` has `total_cost_usd` (GOV-0010 builder run: $0.376) and `readUsage` (`agents/run.ts:169-187`) discards it; the last runs alone add up to $71.6; `packages/meta` says "the factory records no money".
- Record `cost_usd` in `*_finished` events (coordinate with the run-result fields of `task show`: if FHD-0009 already added the event fields, reuse them).
- `budget.max_usd` per project (`project.md` field and `budget.default_max_usd`), enforced like `max_tokens` (pause, History line, NEEDS YOU).
- Show `$` in `trace`, `metrics`/`metrics.md`, the view totals (replace the "165.8M in / 2.0M out" noise, U10) and the budget table. `dispatch.mjs cost [<task>|--project <id>]` prints tokens and dollars from events.
- C11: fix README:84 and `docs/GUARDRAILS.md:78` ("cache reads excluded"; cache writes are excluded too).
- Document new keys in `config.example.yml`.

## Acceptance criteria
- Tests: a finished run records `cost_usd`; a project over `max_usd` is paused; `cost` output for a fixture.
- Docs state which tokens count. All repo checks pass.

## Log

- 2026-12-04 23:29 dispatcher started builder in <worktree>
- 2026-12-04 23:40 decision: cost_usd was already recorded in *_finished events (FHD-0009), so reused it; max_usd pauses before the token check; the tokens-in figure in view/trace totals was replaced by dollars in the view only (trace keeps tokens and adds $)
- 2026-12-04 23:40 dispatcher pushed task/FHD-0021-record-cost-usd-budget-max-usd-cost-command-e9-m and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/137
- 2026-12-04 23:42 dispatcher started reviewer for 3f1f41e
- 2026-12-04 23:44 review approved (round 1), merging
- 2026-12-04 23:44 PR https://github.com/assisrafael/agentic-software-factory/pull/137 labeled approved
- 2026-12-04 23:45 PR https://github.com/assisrafael/agentic-software-factory/pull/137 (approved) merged into main on GitHub
- 2026-12-04 23:45 done: PR merged by the dispatcher
- 2026-12-04 23:45 removed worktree <worktree>

## Result

Added project max_usd and budget.default_max_usd (pause + History + NEEDS YOU, like max_tokens), dispatch cost [<task>|--project <id>] (new src/cost.ts), dollars in trace, metrics.md (task/project tables, budget table, summary), metrics.tsv and view totals; registered max_usd field, config.example.yml, README and GUARDRAILS corrected (cache reads and writes excluded from token budget). Tests added (cost.test.ts, max_usd pass test); pnpm test (581), typecheck, lint, format:check, build:check, smoke, install-test all pass.

## Review

### Round 1 (2026-12-04 23:44) - reviewer run c3232793

- **nit** `packages/meta/src/cost/compute.ts:104` Stale note: 'the factory records no money, so no cost is computed'. The task Evidence cites this very statement, and cost_usd is now recorded. Either update it or leave it to a follow-up (packages/meta is not in the task's touches).

- **nit** `packages/sf/src/metrics.ts:331` The renderTsv header comment lists the columns up to lead_ms; the new 13th column (cost in dollars, read by view.ts as f[12]) is not listed. Add it so the positional contract is documented.

- **nit** `packages/sf/README.md:55` The Trace paragraph says runs show 'models and tokens' and does not mention the new dollar total. The new max_usd bullet states it, but this paragraph is now incomplete.

- **nit** `packages/sf/src/trace.ts:299` Trace total has no test asserting the new dollar figure, and `'$' + ...toFixed(2)` duplicates the usd() helper in budget.ts. Reuse usd() and add a small assertion.

- **info** Acceptance met: cost_usd in *_finished events already existed (readUsage, FHD-0009, covered by task-show.test); max_usd pauses once with History and NEEDS YOU (pass.test); cost output covered by cost.test; README, GUARDRAILS (C11) and config.example.yml updated. Checked with pnpm test (581 pass), typecheck, lint, format:check and build:check; git status is clean.

**Verdict: approved** (3f1f41e)
