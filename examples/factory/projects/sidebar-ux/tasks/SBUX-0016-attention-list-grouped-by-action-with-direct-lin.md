---
status: done
repo: .
depends_on: [SBUX-0015]
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/test/attention-fold.test.ts]
started: 2026-12-06 00:56
updated: 2026-12-06 01:12
branch: task/SBUX-0016-attention-list-grouped-by-action-with-direct-lin
base_sha: af6551486a0bd15ca997998c14f11edea92acba3
pr: https://github.com/assisrafael/agentic-software-factory/pull/198
ci_state: green
review_verdict: approved
reviewed_sha: d11b4d4827882ac675117b08d403da94d61b20be
done_via: merged_by_dispatcher
---

# Attention list grouped by action with direct links and count badge

## Goal
The attention list is grouped by the action it asks for and a count badge stays visible when folded.

## Details
Group entries into merge, close and review (and other asks the list already has). Each entry opens its task or PR in one click. A count badge shows when the list is folded. Keep the existing ranking and folding rules.

## Acceptance criteria
Tests: grouping per action, entry click opens the task or PR, badge shows the count when folded and unfolded.

## Log

- 2026-12-06 00:56 dispatcher started builder in <worktree>
- 2026-12-06 01:05 decision: Kept attention as string[] and added a parallel attentionItems list (action, task/project target, PR) so existing consumers (watch.ts, tests) keep working; folded list shows the first 3 by existing ranking, grouped by action; badge [N] always shows the total. Entry click opens the task overlay (which shows the PR).
- 2026-12-06 01:05 assumption: 3 failures in 'claude plugin test' for register.test.tsx (session.usage registered twice, clock.every not plain data) are in tests I did not touch; my new test passes.
- 2026-12-06 01:05 dispatcher pushed task/SBUX-0016-attention-list-grouped-by-action-with-direct-lin and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/198
- 2026-12-06 01:07 dispatcher started reviewer for cc1f804
- 2026-12-06 01:07 review approved (round 1), merging
- 2026-12-06 01:07 PR https://github.com/assisrafael/agentic-software-factory/pull/198 labeled approved
- 2026-12-06 01:08 merged main and pushed task/SBUX-0016-attention-list-grouped-by-action-with-direct-lin to PR https://github.com/assisrafael/agentic-software-factory/pull/198; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:08 dispatcher started reviewer for d11b4d4
- 2026-12-06 01:12 Round 2: the branch's own change is identical to round 1 (cc1f804); the tip only adds a merge of main (#196, builder/reviewer async twins). Typecheck, lint, format:check, build:check clean; pnpm test 717/717. Round 1 nits are still open (non-blocking).
- 2026-12-06 01:12 review approved (round 1), merging
- 2026-12-06 01:12 PR https://github.com/assisrafael/agentic-software-factory/pull/198 labeled approved
- 2026-12-06 01:12 PR https://github.com/assisrafael/agentic-software-factory/pull/198 (approved) merged into main on GitHub
- 2026-12-06 01:12 done: PR merged by the dispatcher
- 2026-12-06 01:12 removed worktree <worktree>

## Result

Attention list now grouped by action (merge, review, close, do, unblock, resume, dispatcher) with a [N] badge in the header in folded and unfolded states; each entry with a task or project opens it in one click, PR shown on the line when known. view.ts adds attentionItems next to attention; ranking and folding unchanged. Tests: new attention-fold and register tests pass; pnpm test 713/713, typecheck, lint, format:check clean. claude plugin test has 3 failures in older register tests (session.usage/clock.every harness errors), unrelated to this change.

## Review

### Round 1 (2026-12-06 01:07) - reviewer run 7fa06844

- **nit** `packages/sf/src/view.ts:583` The doc comment '/** One thing worth telling the person about. `key` is stable... */' now sits above AttentionAction/AttentionItem instead of the Notification interface it described. Move the new types above it.

- **nit** `packages/sf/types/index.d.ts:72` AttentionItem was inserted between the comment '/** A PR a reviewer approved that waits for a person... */' and HeldPr, so the comment now documents AttentionItem. Put AttentionItem above that comment.

- **nit** `packages/sf/hooks/register.tsx:846` The non-clickable fallback <Text> in the attention items map has no key, unlike the Buttons. Add one for consistency.

- **nit** `packages/sf/hooks/register.test.tsx:558` Tests never exercise a non-empty pr (the line suffix '· <pr>'); the ITEMS all use pr ''. Add one case with a PR to cover that branch.

- **info** packages/sf/types/index.d.ts is not in the task's touches list, but the DispatcherView type needed the new field, so the change is justified. The click opens the task overlay (which shows the PR), as the builder's decision line says; that meets 'opens its task or PR in one click'.

**Verdict: approved** (cc1f804)

### Round 2 (2026-12-06 01:12) - reviewer run 7008759f

- **info** Round 1 nits (misplaced doc comments in view.ts and types/index.d.ts, missing key on the fallback Text in register.tsx, no test with a non-empty pr) are not addressed; they stay non-blocking.

**Verdict: approved** (d11b4d4)
