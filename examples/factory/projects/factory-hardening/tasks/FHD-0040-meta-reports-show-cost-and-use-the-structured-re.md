---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/meta/src/cost/, packages/meta/src/review/, packages/meta/test/, packages/meta/README.md, packages/sf/README.md]
started: 2026-12-05 10:16
updated: 2026-12-05 10:32
branch: task/FHD-0040-meta-reports-show-cost-and-use-the-structured-re
base_sha: 9aa66c274654e28cab2ecb8c631a840006d0cb7f
pr: https://github.com/assisrafael/agentic-software-factory/pull/158
ci_state: green
review_verdict: approved
reviewed_sha: 8f5d1fd4a3186a1d7dbaec84819680ea517b8c2d
done_via: merged_by_dispatcher
---

# Meta reports: show cost and use the structured review findings

## Goal
`cost` shows the dollars the factory records, and `review` fills its findings section from the structured review findings. Both reports stop saying the data does not exist.

## Details
- **Cost:** `packages/meta/src/cost/compute.ts:104` prints "the factory records no money, so no cost is computed", but each agent run's `total_cost_usd` is recorded as `usage.cost_usd` in the `*_finished` events (FHD-0021). Add cost per task, per project and per model to the report, with the share spent on rework, conflicts and failed runs. Show runs without a recorded cost as unavailable, never as $0 (the metrics table shows $0.00 for runs before cost recording; the report must not copy that). Remove the banner.
- **Review findings:** `packages/meta/src/review/report.ts:11` and `:61` say "no structured findings" and "Needs the structured review findings parser of task KGR-0007". The parser exists (`ReviewFinding` and `ReviewRound` in `packages/core/src/tasks/review.ts`). Use it for findings per round, must-fix share per round and severity per round. Anything that cannot be parsed stays `unavailable` with the reason.
- **Docs:** `packages/meta/README.md:17` ("No money is computed: the factory records none") and the metrics section of `packages/sf/README.md` ("Only tokens and turns are recorded, not cost") describe the new behavior.
- Do not change the delivery report: its "4 human task(s) left out" note is correct.

## Acceptance criteria
- Tests: `cost` reports dollars for a fixture with recorded cost, marks a run without cost as unavailable, and `review` reports must-fix share per round from a fixture with findings.
- `grep -rn "records no money\|records none\|no structured findings"` over `packages/meta` and the READMEs finds nothing. All repo checks pass and `dist/` is rebuilt.

## Log

- 2026-12-05 10:16 dispatcher started builder in <worktree>
- 2026-12-05 10:26 dispatcher pushed task/FHD-0040-meta-reports-show-cost-and-use-the-structured-re and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/158
- 2026-12-05 10:28 dispatcher started reviewer for 9ce0f80
- 2026-12-05 10:28 Goal, details and both acceptance criteria met: cost dollars per task/project/model with unavailable (never $0) for runs without cost, waste share of cost, review findings per round from core parseReview, docs updated, removed-phrase grep is empty, dist rebuilt, scope limited to meta and READMEs, CI green.
- 2026-12-05 10:28 review approved (round 1), merging
- 2026-12-05 10:28 PR https://github.com/assisrafael/agentic-software-factory/pull/158 labeled approved
- 2026-12-05 10:29 merged main cleanly and pushed task/FHD-0040-meta-reports-show-cost-and-use-the-structured-re to PR https://github.com/assisrafael/agentic-software-factory/pull/158; packages/sf/README.md changed on both sides; packages/core/src/tasks/validate.ts, packages/sf/src/task-add.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:29 dispatcher started reviewer for 8f5d1fd
- 2026-12-05 10:32 Round 2: merge of main only; meta changes identical to round 1 tip. typecheck, lint, format:check, build:check clean; pnpm test 635 pass; removed-phrase grep empty; git status clean.
- 2026-12-05 10:32 review approved (round 1), merging
- 2026-12-05 10:32 PR https://github.com/assisrafael/agentic-software-factory/pull/158 labeled approved
- 2026-12-05 10:32 PR https://github.com/assisrafael/agentic-software-factory/pull/158 (approved) merged into main on GitHub
- 2026-12-05 10:32 done: PR merged by the dispatcher
- 2026-12-05 10:32 removed worktree <worktree>

## Result

`cost` now reports dollars from `usage.cost_usd`: total, plus tables per task, project and model, plus the share of cost spent on rework, conflicts and failed runs. A run without a recorded cost shows as "unavailable" and is left out of sums, never $0. The "records no money" banner is gone.
`review` now fills its Findings section from core's `parseReview`: findings per round, findings per review, must-fix share and severity (must-fix, nit, info) per round. It counts only reviewer entries; human and CI entries are noted as left out. A round with no findings shows its must-fix share as unavailable. When no review section can be read, the metrics stay unavailable with the reason.
The cost command and the overview pass the project name. READMEs for meta and sf are updated. `dist/` is rebuilt.
Checked: fixtures and tests added (cost dollars, a run without cost, must-fix share per round). `pnpm test` (635 pass), typecheck, lint, format:check and build:check are all clean. The grep for the removed phrases finds nothing.

## Review

### Round 1 (2026-12-05 10:28) - reviewer run 43c4948d

- **nit** `packages/meta/src/cost/compute.ts:268` A per-task or per-model row with some runs lacking a cost shows the partial sum (e.g. '1.80') as if complete; only the 'Runs without recorded cost' column and the note show it is a lower bound. Acceptable, but a marker like '1.80+' would be clearer.

**Verdict: approved** (9ce0f80)

### Round 2 (2026-12-05 10:32) - reviewer run 08cf6f48

**Verdict: approved** (8f5d1fd)
