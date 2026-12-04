---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/agents/rules.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/resolver.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 12:46
updated: 2026-12-04 12:56
branch: task/RVW-0022-builder-commit-trailers-in-one-block
base_sha: 6ee22ad5d42a63956413d253a231b541a12870b6
retries: 0
retry_after: 1796387988265
pr: https://github.com/assisrafael/agentic-software-factory/pull/114
ci_state: green
review_verdict: approved
reviewed_sha: 62215861f83fa7b845cf4fc4c8b939e8345d71c7
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Builder and resolver commits keep all trailers in one block

## Goal
No task is blocked by the provenance check because `Factory-Task` and `Co-Authored-By` ended up in different paragraphs of a commit message.

## Details
Since GOV-0007 (PR #99) CI rejects a task-branch commit whose last paragraph has no `Factory-Task` trailer (`scripts/check-provenance.mjs`, which, like git, reads only the last block as trailers). GOV-0008 (PR #100), GOV-0010 (PR #102) and KGR-0008 (PR #110) were blocked on it. The builder writes `Factory-Task` and `Factory-Agent` in one block, then the attribution rule it is given (a `Co-Authored-By` line) is appended as a new paragraph after them, so the last block holds only `Co-Authored-By`. Some commits had the reverse order or no `Factory-Task` at all. Each case needed a force push of a published commit, which an agent may not do.

- **Prompt:** in `provenanceLine` (`agents/rules.ts`) say that every trailer, including any `Co-Authored-By` line, goes in the same final block, with no blank line between them, and that the block is the last paragraph. Show the command: `git commit --trailer "<Factory-Task>" --trailer "<Factory-Agent>" --trailer "Co-Authored-By: ..."`.
- **Safety net in the dispatcher:** before the builder or resolver is collected (the branch is pushed), check each new commit on the branch with the same rule as `scripts/check-provenance.mjs` (put the trailer parsing in one shared function). A commit that fails because its trailers are split across blocks, or `Factory-Task` is missing, is fixed by the dispatcher in the task's worktree, only for commits that are not yet on GitHub: rewrite the message (no content change) before the first push. Never rewrite a commit already pushed; for those log once and block with a clear reason.
- **Docs:** `packages/sf/README.md`, the provenance section: the trailers form one block at the end of the message.

## Acceptance criteria
- A test: a message with `Factory-Task` and `Factory-Agent` followed by a blank line and `Co-Authored-By` is normalised into one block, and the CI rule then accepts it. A message with no `Factory-Task` gets it added. Message bodies are otherwise unchanged.
- A test: an unpushed non-conforming commit is rewritten before the push; a pushed one is not touched and gets one Log line.
- The prompt text from `provenanceLine` contains the one-block rule (tested).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 12:17 dispatcher started builder in <worktree>
- 2026-12-04 12:29 builder ended on a crash failure (no output); back to todo, retry 1 of 3
- 2026-12-04 12:40 dispatcher started builder in <worktree>
- 2026-12-04 12:42 assumption: A pushed non-conforming commit blocks the task with needs_human; 'pushed' means reachable from any remote-tracking branch.
- 2026-12-04 12:44 dispatcher started reviewer for 3dc5370
- 2026-12-04 12:46 lint, format:check, typecheck, test (491 pass), smoke and build:check all pass; git status clean. Prompt rule, shared parser (scripts/provenance-trailers.mjs) and README are as specified. Verdict is changes_requested for the base_sha range false positive and the missing checkProvenance test.
- 2026-12-04 12:46 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 12:46 dispatcher started builder in <worktree>
- 2026-12-04 12:52 dispatcher started reviewer for a7e0d46
- 2026-12-04 12:53 Round 2: both round-1 must-fix items are fixed (base-branch commits excluded from the range, with a test; checkProvenance tested for pushed/unpushed). lint, format:check, typecheck, test (498 pass), smoke and build:check all pass; git status clean.
- 2026-12-04 12:53 review approved (round 2), waiting for your merge
- 2026-12-04 12:53 PR https://github.com/assisrafael/agentic-software-factory/pull/114 labeled approved
- 2026-12-04 12:54 merged main cleanly and pushed task/RVW-0022-builder-commit-trailers-in-one-block to PR https://github.com/assisrafael/agentic-software-factory/pull/114; packages/sf/README.md, packages/sf/dist/builder.mjs, packages/sf/dist/dispatch.mjs, packages/sf/dist/resolver.mjs, packages/sf/dist/reviewer.mjs +4 more changed on both sides; packages/core/src/tasks/index.ts, packages/core/src/tasks/records.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/planner.ts, packages/sf/src/journal.ts +3 more changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-04 12:54 dispatcher started reviewer for 6221586
- 2026-12-04 12:55 Round 2 on merge tip 6221586: the merge of main brings no change to the task's files beyond the main-side updates. lint, format:check, typecheck, test (505 pass), smoke and build:check all pass; git status clean. Acceptance criteria met (one-block prompt rule tested, shared parser in scripts/provenance-trailers.mjs, normalise/rewrite/pushed tests, checkProvenance tests, README).
- 2026-12-04 12:55 review approved (round 2), waiting for your merge
- 2026-12-04 12:55 PR https://github.com/assisrafael/agentic-software-factory/pull/114 labeled approved
- 2026-12-04 12:56 PR https://github.com/assisrafael/agentic-software-factory/pull/114 (approved) merged into main on GitHub
- 2026-12-04 12:56 done: PR merged by the dispatcher
- 2026-12-04 12:56 removed worktree <worktree>

## Result

Fixed both must-fix findings. The provenance range now excludes commits reachable from the base branch and origin/<base>, so commits merged in from main are no longer checked (test added with a main commit merged into the task branch). Added a checkProvenance test: a pushed bad commit blocks the task with needs_human, gets one Log line (still one after a second call) and is not rewritten; an unpushed one is rewritten and logged. Nit fixed: a task already blocked is not overwritten. Merged origin/main (merge, no rebase, no force push). lint, format:check, typecheck, test, smoke and build:check pass; dist committed. Not done: the README/Result note about the builder pushing before collection (optional nit).

PR: https://github.com/assisrafael/agentic-software-factory/pull/114

## Review

### Round 1 (2026-12-04 12:46) - reviewer run 4e1fbf24

- **must-fix** `packages/sf/src/agents/provenance.ts:26` `rev-list base_sha..branch` includes commits merged in from the base branch. base_sha is never updated, so after the resolver merges main into the task branch (or a builder merges/rebases main), every new main commit is in the range. Those commits have no Factory-Task trailer and are on origin/main, so they land in `pushedBad`, and `checkProvenance` blocks the task (`needs_human`) with a false Log line. Reproduced: main gets one commit after base, then `git merge main` on the task branch gives `rev-list --no-merges <base>..task/T-1` = 2 commits but `main..task/T-1` = 1. CI uses the PR base, so it does not flag them. This breaks the resolver path (checkProvenance runs on every resolved conflict). If local main is ahead of origin, such commits could even be rewritten. Fix: restrict the range to commits not reachable from the base branch (e.g. `rev-list base_sha..branch --not <origin/base_branch>`, or start from `git merge-base`), and add a test with a main commit merged into the branch.

- **must-fix** `packages/sf/test/provenance.test.ts:83` Acceptance criterion: "a pushed one is not touched and gets one Log line". The new test covers only `fixBranchProvenance` (pushedBad list). `checkProvenance` (builder.ts), which writes the Log line with `appendLogOnce`, blocks the task and calls the fix when a builder/resolver ends, has no test at all (grep finds it only in builder.ts and resolver.ts). Add a test that runs it on a task with a pushed bad commit and asserts the single Log line (also after a second call) and the blocked status, and one with an unpushed commit asserting the rewrite Log line.

- **nit** `packages/sf/src/agents/builder.ts:183` The builder prompt tells the builder to push and open the PR itself, so by the time collectBuilders runs its commits are normally already pushed. The safety net then only blocks (needs_human) and rarely rewrites; it mainly helps with open_pr: false and the resolver. This matches the task text literally, but the incident it targets (builder pushes a bad commit) is not repaired. Consider noting this in the README or Result.

- **nit** `packages/sf/src/agents/builder.ts:194` `setFields(... status: 'blocked', blocked_reason: 'needs_human')` runs from a stale snapshot and unconditionally (except `done`). It overwrites a status or blocked_reason the builder or a crash path already set (for example a builder that ended `blocked` with its own reason, or a crashed builder heading for a retry).

**Verdict: changes_requested** (3dc5370)

### Round 2 (2026-12-04 12:53) - reviewer run 05c2c478

- **nit** `packages/sf/src/agents/resolver.ts:166` checkProvenance can rewrite the branch tip (unpushed resolver merge commit), but newTip was read before it, so the 'conflicts resolved at <sha>' Log line and the following push/new-review flow can name a stale sha. Also, when it blocks the task (pushed bad commit) the resolver path still goes on to push and relabel. Consider re-reading the tip after checkProvenance.

- **nit** `packages/sf/src/agents/builder.ts:183` Carried over from round 1: the builder pushes before collection, so the safety net mostly blocks rather than repairs for builder commits; worth one sentence in the README (not blocking).

**Verdict: approved** (a7e0d46)

### Round 2 (2026-12-04 12:55) - reviewer run 15f844fc

- **nit** `packages/sf/src/agents/resolver.ts:166` Carried over from the earlier round: checkProvenance can rewrite the branch tip (unpushed resolver merge commit), but newTip was read before it, so the 'conflicts resolved at <sha>' Log line can name a stale sha; when it blocks the task (pushed bad commit) the resolver path still pushes and relabels. Consider re-reading the tip after checkProvenance. Not blocking.

**Verdict: approved** (6221586)
