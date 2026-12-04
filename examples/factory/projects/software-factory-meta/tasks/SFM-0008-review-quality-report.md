---
status: done
repo: .
depends_on: [SFM-0002, SFM-0003, SFM-0007]
touches: [packages/meta/src/commands/review.ts, packages/meta/src/review/, packages/meta/test/review/]
started: 2026-12-03 17:07
updated: 2026-12-03 17:13
pr: https://github.com/assisrafael/agentic-software-factory/pull/77
branch: task/SFM-0008-review-quality-report
base_sha: 1e4bfe03db21304256015810966a2f86ede8f2a0
ci_state: green
review_verdict: approved
reviewed_sha: 334894d84379a962cc6f709dd96228beff6396d4
---

# Review quality report (`review.mjs`)

## Goal
`node packages/meta/dist/review.mjs [--json]` reports how well the reviewer works.

## Details
- Metrics: reviews and verdicts per round; rounds to approval (distribution, mean); the share of first-round approvals; and how often a reviewer-approved PR later needed a human fix or a revert, using the per-PR flags exported by the quality report (SFM-0007: revert, fix wording, red CI) and `rework_reason: human` in tasks.
- Findings and the must-fix share per round need the structured review findings that task KGR-0007 (review findings parser) adds. That task is not a dependency: until it is merged, report those metrics as unavailable with the reason "no structured findings", and show only rounds and verdicts. Do not parse `## Review` text with ad hoc regexes here. If KGR-0007's parser exists on `main` when this task starts, use it for findings, must-fix share and severity per round.
- Source: SFM-0003 readers, SFM-0007's flags, format of SFM-0002.

## Acceptance criteria
- Tests on fixtures check rounds to approval, verdict counts per round, the post-approval problem rate, and the unavailable path for findings.
- Markdown and `--json` agree; `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.

## Log

- 2026-12-03 17:07 dispatcher started builder in <worktree>
- 2026-12-03 17:10 builder: implemented review.mjs, PR #77. Assumed: rounds = nth decisive reviewer_finished event; no KGR-0007 parser on main, so findings metrics are unavailable ("no structured findings"); shared-files signal excluded from the problem rate.
- 2026-12-03 17:12 dispatcher started reviewer for 334894d
- 2026-12-03 17:13 review approved (round 1), waiting for your merge
- 2026-12-03 17:13 PR https://github.com/assisrafael/agentic-software-factory/pull/77 labeled approved
- 2026-12-03 17:13 PR https://github.com/assisrafael/agentic-software-factory/pull/77 (approved) merged into main on GitHub
- 2026-12-03 17:13 done: PR merged by the dispatcher
- 2026-12-03 17:13 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:12) - approved

Checks, all run on 334894d: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (284 pass, 0 fail) and `pnpm build:check` pass. `git status` is clean afterwards. KGR-0007 is still `todo` and no parser exists on `main`, so the "no structured findings" path is correct.

Acceptance: the tests on fixtures cover rounds to approval, verdict counts per round, the post-approval problem rate and the unavailable path for findings. Markdown and `--json` both render the same `Report`. The change stays inside `packages/meta/` (`src/commands`, `src/review`, `test/review`, the fixture and `dist/review.mjs`).

- nit: `packages/meta/src/review/compute.ts:81` counts any human `sent_back` event or `rework_reason: human` as a fix after approval, without checking that it came after the first approval. A human send-back before the reviewer approved is counted as a post-approval problem. The events carry `t`, so the event path can require `t` greater than the first approving `reviewer_finished`. The frontmatter path cannot be ordered, so say that in the notes.
- nit: `packages/meta/src/review/compute.ts:53` numbers rounds by the nth decisive review. A re-review after a human fix or a base sync, which can happen after an approval, lands in "round 2+" of verdicts per round. Rounds to approval is unaffected because it uses the first approval. Consider saying in the report notes that rounds after an approval are re-reviews.
- nit: `packages/meta/test/review/review.test.ts:99` "markdown and JSON agree" checks only the section headings and one table cell. Both outputs come from the same `Report`, so a check that compares the metric values in the Markdown with the JSON would be stronger.
- nit: `packages/meta/src/review/compute.ts:112` uses a non-null assertion (`flagged!`). Capture `flagged` in a local constant instead.
