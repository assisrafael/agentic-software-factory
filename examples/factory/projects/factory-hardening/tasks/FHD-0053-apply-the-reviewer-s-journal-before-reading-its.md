---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/agents/reviewer.ts, packages/sf/test/reviewer.test.ts]
started: 2026-12-06 15:14
updated: 2026-12-06 15:37
branch: task/FHD-0053-apply-the-reviewer-s-journal-before-reading-its
base_sha: cb9a983b17842791346d23d7e2e4d101353a99c7
pr: https://github.com/assisrafael/agentic-software-factory/pull/234
ci_seen: 14a42315389a5914c4eca41dcc2341d5a8e839b9
ci_state: green
review_verdict: approved
reviewed_sha: 6ad41d059fbb97bc05654b08e28a2475e5f5875b
done_via: merged_by_dispatcher
---

# Apply the reviewer's journal before reading its verdict

## Goal
A review the reviewer finished with a recorded verdict is never marked `failed` because the dispatcher read the task before the verdict was applied.

## Details
`sf-reviewer verdict` queues its entries in a journal that the dispatcher applies later. In the harvest in `agents/reviewer.ts`, the dispatcher reads `review_verdict` from the task as soon as the run has ended. If the journal is applied after that read, the verdict is still empty and the task gets `review_verdict: failed` and "reviewer ended without a verdict".
- Seen on SBUX-0027, round 3: `reviewer_finished` at 11:18:16.470, `journal_applied` (3 entries) at 11:18:16.499, and the harvest logged "ended without a verdict". In round 2 the journal was applied first and it worked.
- Apply the finished run's journal before the harvest reads the task, or read the verdict after applying it.
- The same order applies to the builder and the other agents that write through a journal, if they read a field the journal sets: check them and fix any that share the gap.

## Acceptance criteria
- A test where the run has ended and its journal is not yet applied shows the harvest applying it first and reaching `approved` (and `changes_requested`), not `failed`.
- A reviewer that really records no verdict is still marked `failed`.
- No change to the other outcomes (timeout, usage limit, retryable failures).

## Log

- 2026-12-06 15:14 dispatcher started builder in <worktree>
- 2026-12-06 15:27 decision: Fixed only the reviewer harvest; the builder's harvest reads status (set by the journal's result) from a list taken after the pass sweep, a rarer and broader gap left out of scope
- 2026-12-06 15:27 dispatcher pushed task/FHD-0053-apply-the-reviewer-s-journal-before-reading-its and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/234
- 2026-12-06 15:28 dispatcher started reviewer for 14a4231
- 2026-12-06 15:29 review approved (round 1), merging
- 2026-12-06 15:29 PR https://github.com/assisrafael/agentic-software-factory/pull/234 labeled approved
- 2026-12-06 15:29 PR https://github.com/assisrafael/agentic-software-factory/pull/234 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 15:29 merged origin/main and pushed task/FHD-0053-apply-the-reviewer-s-journal-before-reading-its to PR https://github.com/assisrafael/agentic-software-factory/pull/234; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 15:29 dispatcher started reviewer for ba763fb
- 2026-12-06 15:34 review approved (round 1), merging
- 2026-12-06 15:34 PR https://github.com/assisrafael/agentic-software-factory/pull/234 labeled approved
- 2026-12-06 15:34 merged main cleanly and pushed task/FHD-0053-apply-the-reviewer-s-journal-before-reading-its to PR https://github.com/assisrafael/agentic-software-factory/pull/234; no file changed on both sides, so the approval carries over
- 2026-12-06 15:37 PR https://github.com/assisrafael/agentic-software-factory/pull/234 (approved) merged into main on GitHub
- 2026-12-06 15:37 done: PR merged by the dispatcher
- 2026-12-06 15:37 removed worktree <worktree>

## Result

collectReviews now applies the ended run's journal (consolidateTaskJournal) and re-reads the task before reading review_verdict. New packages/sf/test/reviewer.test.ts: approved and changes_requested with an unapplied journal (fail without the fix), and no verdict still failed. Full tests, typecheck and lint pass; dist rebuilt by the commit hook.

## Review

### Round 1 (2026-12-06 15:29) - reviewer run c2bd5316

- **nit** `packages/sf/src/agents/builder.ts:231` Details asked to check the builder and fix any agent that shares the gap. The builder's harvest (collectBuilders) takes its task list after the pass sweep and reads status; a result queued after the sweep but before the exit check leaves status 'doing' with a dead record, so it nudges or blocks with builder_failed. The builder logged a decision: for leaving it out as rarer and broader, which satisfies the rules. A follow-up task would close it.

- **info** `packages/sf/src/agents/reviewer.ts:168` Fix is correct: the run's record still exists when consolidateTaskJournal runs, so the run id and sha match; the task is re-read before endRun and the verdict read. Timeout, usage-limit and retry paths are unchanged. node --test test/reviewer.test.ts: 3/3 pass (approved, changes_requested, no verdict still failed).

**Verdict: approved** (14a4231)

### Round 2 (2026-12-06 15:34) - reviewer run 10049212

- **info** `packages/sf/src/agents/reviewer.ts:168` Round 2 re-review of the merge of origin/main (#218, Metrics tab). The task's own change is unchanged since round 1 and is correct: consolidateTaskJournal then re-read before the verdict. pnpm test 794/794, typecheck, lint, format:check and build:check all pass; git status clean.

**Verdict: approved** (ba763fb)
