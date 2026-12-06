---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/meta/src/quality/, packages/meta/test/, packages/meta/README.md]
started: 2026-12-05 10:22
updated: 2026-12-05 10:51
branch: task/FHD-0041-quality-report-count-only-gating-workflows-and-m
base_sha: 9aa66c274654e28cab2ecb8c631a840006d0cb7f
pr: https://github.com/assisrafael/agentic-software-factory/pull/159
ci_seen: 3ef8ecd765c5c0abc20ec831e967111451bf9b25
ci_state: green
review_verdict: approved
reviewed_sha: 75323ad2b9840136c12fd56cfdd3b1d04b27a287
conflict_round: 1
done_via: merged_by_dispatcher
---

# Quality report: count only gating workflows, and make the shared-files signal usable

## Goal
The quality report's red-CI signal counts only the workflows that gate a merge, and the shared-files signal evaluates recent PRs too, so the report stops flagging noise and stops measuring nothing.

## Details
Today's report (`node packages/meta/dist/quality.mjs`): 29 of 128 PRs flagged for red CI, of which 22 are the `Docs` workflow failing on dead links (since fixed) and one is the `Dependabot Updates` workflow; the shared-files signal evaluates 0 of 153 PRs because all were merged less than 14 days ago.
- **Red CI** (`packages/meta/src/quality/signals.ts:136-145`): the red check takes the first run of each workflow after the merge. Count only workflows listed in a config key, `quality.gating_workflows` (default `CI`; read from `config.yml`, with the default in the core defaults), and show other red workflows as a separate informational line, not as a flag. State the list in the report header.
- **Shared files** (`signals.ts:154-170`): a PR merged less than `--window-days` ago is skipped entirely. Evaluate it against the PRs that followed it so far, and mark the result as partial with the days observed ("followed for 3 of 14 days"), instead of skipping it. The share is over the evaluated PRs.
- Keep the other two signals unchanged, and keep the four signals separate (never combined into one score).
- Update `packages/meta/README.md` for the new key and the partial window.

## Acceptance criteria
- Tests: a fixture with a red `Docs` run and a green `CI` run is not flagged and appears on the informational line; a red `CI` run is flagged; a PR merged 2 days ago is evaluated as partial, not skipped.
- Run against this factory, the red-CI count drops from 29 and the shared-files line evaluates PRs. All repo checks pass and `dist/` is rebuilt.

## Log

- 2026-12-05 10:22 dispatcher started builder in <worktree>
- 2026-12-05 10:38 decision: Non-gating red runs are kept in PrFlags.otherRedCi and shown as one informational note; a PR with only non-gating runs is 'clear' only if one was red, else skipped (no gating run).
- 2026-12-05 10:38 assumption: Partial days are floor(age in days); added quality.gating_workflows to packages/sf/config.example.yml because a test requires every default key there.
- 2026-12-05 10:39 dispatcher pushed task/FHD-0041-quality-report-count-only-gating-workflows-and-m and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/159
- 2026-12-05 10:40 dispatcher started reviewer for 3ef8ecd
- 2026-12-05 10:41 review approved (round 1), merging
- 2026-12-05 10:41 PR https://github.com/assisrafael/agentic-software-factory/pull/159 labeled approved
- 2026-12-05 10:41 PR https://github.com/assisrafael/agentic-software-factory/pull/159 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 10:41 merging the base branch conflicted in packages/meta/dist/overview.mjs, packages/meta/dist/review.mjs, packages/meta/src/review/report.ts; started a resolver (round 1 of 5)
- 2026-12-05 10:45 Resolved packages/meta/src/review/report.ts by keeping both: gatingWorkflows(factory) in readQuality (ours) plus parsedRounds/parseReview reading (theirs). dist/overview.mjs and review.mjs taken --ours then regenerated with pnpm build. Typecheck, 636 tests, lint pass.
- 2026-12-05 10:45 conflicts resolved at 9854e3f; the new tip gets a new review
- 2026-12-05 10:45 pushed task/FHD-0041-quality-report-count-only-gating-workflows-and-m to PR https://github.com/assisrafael/agentic-software-factory/pull/159
- 2026-12-05 10:45 pushed task/FHD-0041-quality-report-count-only-gating-workflows-and-m: GitHub had 3ef8ecd, the tip is 9854e3f
- 2026-12-05 10:47 dispatcher started reviewer for 9854e3f
- 2026-12-05 10:47 review approved (round 1), merging
- 2026-12-05 10:47 PR https://github.com/assisrafael/agentic-software-factory/pull/159 labeled approved
- 2026-12-05 10:48 merged main cleanly and pushed task/FHD-0041-quality-report-count-only-gating-workflows-and-m to PR https://github.com/assisrafael/agentic-software-factory/pull/159; packages/core/src/tasks/validate.ts, packages/sf/src/task-add.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:48 dispatcher started reviewer for 75323ad
- 2026-12-05 10:50 review approved (round 1), merging
- 2026-12-05 10:51 PR https://github.com/assisrafael/agentic-software-factory/pull/159 labeled approved
- 2026-12-05 10:51 PR https://github.com/assisrafael/agentic-software-factory/pull/159 (approved) merged into main on GitHub
- 2026-12-05 10:51 done: PR merged by the dispatcher
- 2026-12-05 10:51 removed worktree <worktree>

## Result

Added quality.gating_workflows (default [CI], in core defaults/types/loader and config.example.yml). Red CI now flags only gating workflows; other red workflows show as an informational line, and the report header lists the gating workflows. Shared-files now evaluates PRs merged inside the window against the PRs that followed so far and marks them partial (followed for N of 14 days) instead of skipping them. The share is over the evaluated PRs. README updated and dist rebuilt. New tests cover red Docs with green CI (not flagged, shown as informational), red CI (flagged) and a PR merged 2 days ago (partial). pnpm test (632 pass), typecheck, lint and format:check all pass. Against this factory, red CI went from 29 flagged to 5, and shared-files now evaluates all 156 PRs.

## Review

### Round 1 (2026-12-05 10:41) - reviewer run 0c03d13c

- **nit** `packages/meta/src/quality/signals.ts:183` The bare block '{ ... }' around the shared-files computation only scopes 'age' and 'partial'; extract a small helper or drop the braces for clarity.

- **nit** `packages/meta/test/quality/quality.test.ts:156` No test covers the new 'skipped: no gating workflow run found' branch in ciState (only non-gating runs, all green), or a PR with a partial window and no later PR (clear + partial). Worth one case each.

- **info** Acceptance criteria met: gating_workflows (default [CI]) in core defaults/types/loader/config.example.yml with validation; header states the list; non-gating red shown on an informational note; shared-files evaluates young PRs as partial ('followed for N of 14 days') over evaluated PRs; README updated; dist rebuilt; CI green. Reported numbers (29 -> 5 flagged, all PRs evaluated) were not re-run.

**Verdict: approved** (3ef8ecd)

### Round 2 (2026-12-05 10:47) - reviewer run 9ff9c441

- **info** Round 2: only the merge of origin/main since round 1 (resolved in report.ts with both sides kept, dist rebuilt; no mode changes, tree clean). Quality changes unchanged and meet the acceptance criteria. Round-1 nits (bare block in signals.ts, missing tests for the 'no gating run' and partial+no-later-PR cases) still stand, non-blocking.

**Verdict: approved** (9854e3f)

### Round 3 (2026-12-05 10:50) - reviewer run 6c7ccd0b

- **nit** `packages/meta/src/quality/signals.ts:183` Carried over from rounds 1-2: the bare block around the shared-files computation only scopes 'age' and 'partial'. Drop the braces or extract a helper. The 'no gating workflow run found' branch and the partial-with-no-later-PR case still have no tests.

- **info** Round 3 is only the merge of origin/main (task-add and validate.ts changes, the async-dispatcher design doc). The quality changes are unchanged and meet the acceptance criteria. At 75323ad: typecheck passes, pnpm test passes (637 of 637), lint and format:check pass, and pnpm build leaves a clean tree with no dist drift.

**Verdict: approved** (75323ad)
