---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/merge.ts, packages/sf/src/agents/resolver.ts, packages/sf/test/, packages/sf/README.md]
overlap: off
started: 2026-12-05 15:30
updated: 2026-12-05 15:54
branch: task/FHD-0045-resolve-generated-file-merge-conflicts-without-a
base_sha: faa2c0665edeae713c4de58970eaad2b1ee6b487
pr: https://github.com/assisrafael/agentic-software-factory/pull/169
ci_seen: 6dd42a23911821c16de731efb6ae5b8396a57af4
ci_state: green
review_verdict: approved
reviewed_sha: 6dd42a23911821c16de731efb6ae5b8396a57af4
conflict_round: 2
done_via: merged_by_dispatcher
---

# Resolve generated-file merge conflicts without an agent

## Goal
A pull request that conflicts only on generated files no longer costs a resolver agent run, a new review and a new CI run: it is fixed automatically and keeps its approval.

## Details
- When the only conflicted files are generated ones (the built `dist/` folders and its source-hash file), the dispatcher resolves the conflict itself: it takes the base branch's version, rebuilds, and commits the result to the task branch.
- The task's approval is kept, because nothing hand-written changed. The review log says so.
- If any other file also conflicts, behavior is unchanged: the resolver agent handles the whole conflict.
- A rebuild that fails leaves the task as it is today (resolver agent, then blocked after the conflict limit) and logs why.
- Each of these automatic resolutions counts in the conflict statistics, but does not count toward the conflict round limit.
- Out of scope: changing which files are committed, or any git merge driver.

## Acceptance criteria
- A branch whose only conflict is the source-hash file or `dist/` is resolved with no resolver run, and its review verdict is still approved afterwards.
- A branch with a conflict in a hand-written file as well still goes to the resolver, unchanged.
- A failing rebuild falls back to the resolver and logs the reason.
- No new review or CI run is triggered by an automatic resolution beyond the push itself.

## Implementation notes
Generated files are the ones `scheduler.ignore` or `linguist-generated` mark (`packages/sf/rules/resolver.md` and the resolver prompt already use that rule, via `git check-attr`). The conflict path is in `merge.ts` ("merge conflict in ... -> resolver (round n)"), the carry-over rule for approvals is `merge.rereview`, and the build is `pnpm build` (the repo's hooks do the same on a clean merge). The rebuild must use the task's worktree, never the main checkout.

## Log

- 2026-12-05 15:30 dispatcher started builder in <worktree>
- 2026-12-05 15:33 decision: Rebuild command is a constant ('pnpm build', exported as rebuild.command for tests) rather than a new config key, to keep the change inside the task's touches; the post-merge approval carry-over still follows merge.rereview as for a clean merge
- 2026-12-05 15:34 dispatcher pushed task/FHD-0045-resolve-generated-file-merge-conflicts-without-a and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/169
- 2026-12-05 15:35 dispatcher started reviewer for 5dff046
- 2026-12-05 15:35 Reviewed diff: auto-resolution in syncBranch meets Goal/Details/criteria; fallback to the resolver (failing rebuild, extra hand-written conflict) is tested and logs the reason; conflict event has auto:true and conflict_round is untouched. merge.test.ts 19/19 pass; no scope creep (README, merge.ts, test, rebuilt dist).
- 2026-12-05 15:35 review approved (round 1), merging
- 2026-12-05 15:35 PR https://github.com/assisrafael/agentic-software-factory/pull/169 labeled approved
- 2026-12-05 15:35 PR https://github.com/assisrafael/agentic-software-factory/pull/169 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 15:35 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 15:43 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated with pnpm build, re-added dist. Tests (647 pass) and lint clean.
- 2026-12-05 15:43 conflicts resolved at dd71f24; the new tip gets a new review
- 2026-12-05 15:43 pushed task/FHD-0045-resolve-generated-file-merge-conflicts-without-a to PR https://github.com/assisrafael/agentic-software-factory/pull/169
- 2026-12-05 15:43 pushed task/FHD-0045-resolve-generated-file-merge-conflicts-without-a: GitHub had 5dff046, the tip is dd71f24
- 2026-12-05 15:44 dispatcher started reviewer for dd71f24
- 2026-12-05 15:45 Round 2: the only change since 5dff046 is the merge of origin/main (ac076fb, sidebar/watch changes) plus regenerated dist/.src-hash; the FHD-0045 code (merge.ts, merge.test.ts, README) is unchanged from the round-1 approval. No new findings; round-1 nits still apply and do not block.
- 2026-12-05 15:45 review approved (round 1), merging
- 2026-12-05 15:45 PR https://github.com/assisrafael/agentic-software-factory/pull/169 labeled approved
- 2026-12-05 15:45 PR https://github.com/assisrafael/agentic-software-factory/pull/169 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 15:45 merging the base branch conflicted in packages/sf/dist/.src-hash, packages/sf/dist/dispatch.mjs; started a resolver (round 2 of 5)
- 2026-12-05 15:51 dist/.src-hash and dist/dispatch.mjs (generated): took ours, regenerated with pnpm build, re-added. Sources (merge.ts, status.ts, queue.ts) merged cleanly. Typecheck, lint, 650 tests pass.
- 2026-12-05 15:51 conflicts resolved at 6dd42a2; the new tip gets a new review
- 2026-12-05 15:51 pushed task/FHD-0045-resolve-generated-file-merge-conflicts-without-a to PR https://github.com/assisrafael/agentic-software-factory/pull/169
- 2026-12-05 15:51 pushed task/FHD-0045-resolve-generated-file-merge-conflicts-without-a: GitHub had dd71f24, the tip is 6dd42a2
- 2026-12-05 15:54 dispatcher started reviewer for 6dd42a2
- 2026-12-05 15:54 Round 3: only change since dd71f24 is the merge of origin/main (#170 landing queue) plus regenerated dist. FHD-0045 code (merge.ts autoResolveGenerated, merge.test.ts, README) is unchanged and merges cleanly with the queue code (carryApproval is called on the auto-resolved carry path too). Round-1 nits still apply, none block.
- 2026-12-05 15:54 review approved (round 1), merging
- 2026-12-05 15:54 PR https://github.com/assisrafael/agentic-software-factory/pull/169 labeled approved
- 2026-12-05 15:54 PR https://github.com/assisrafael/agentic-software-factory/pull/169 (approved) merged into main on GitHub
- 2026-12-05 15:54 done: PR merged by the dispatcher
- 2026-12-05 15:54 removed worktree <worktree>

## Result

In syncBranch (merge.ts), when every conflicted file is generated (scheduler.ignore / linguist-generated), the dispatcher takes the base version, runs pnpm build in the task worktree, commits the merge and continues as a clean merge (approval carries over per merge.rereview; Log says so). Counted as a conflict event (auto: true) but not in conflict_round. A failing rebuild restores the conflicted merge, logs the reason and hands it to the resolver; any non-generated conflict goes to the resolver unchanged. Tests added in merge.test.ts (3 cases); README updated. pnpm typecheck, lint, test (647 pass) and build passed; dist rebuilt and committed.

## Review

### Round 1 (2026-12-05 15:35) - reviewer run c50415a0

- **nit** `packages/sf/src/merge.ts:245` git add -u after the rebuild stages only tracked files, so a new untracked file the build creates under dist/ is not committed by the dispatcher itself (the repo's pre-merge-commit hook adds packages/*/dist, which hides this when hooks are active). Consider 'git add -A -- <dir>' for the generated paths, or leave it as is.

- **nit** `packages/sf/src/merge.ts:245` If a generated file is deleted on the base side (modify/delete conflict), 'git checkout --theirs' fails and the fallback logs 'pnpm build failed: error: ... does not have their version', blaming the build wrongly. It still falls back to the resolver correctly, only the logged reason is off.

- **info** `packages/sf/src/merge.ts:291` Approval carry-over follows merge.rereview, so with the default rereview_paths (packages/*/src/**) a dist conflict caused by a base-side src change is still sent for a new review. This is the logged decision and matches the 'engine source changed on base' rule, but it means the approval is kept only when the base change was outside those paths. Acceptance is met for the generated-only case under the default overlap logic (tests show status done, no resolver, conflict_round unchanged).

**Verdict: approved** (5dff046)

### Round 2 (2026-12-05 15:45) - reviewer run 925363f7

**Verdict: approved** (dd71f24)

### Round 3 (2026-12-05 15:54) - reviewer run b31955f0

**Verdict: approved** (6dd42a2)
