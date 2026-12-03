---
status: todo
repo: .
depends_on: [SFM-0002, SFM-0003, SFM-0007]
touches: [packages/meta/src/commands/review.ts, packages/meta/src/review/, packages/meta/test/review/]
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
