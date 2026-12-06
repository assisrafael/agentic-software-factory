---
status: done
repo: .
depends_on: [SBUX-0005]
touches: [packages/sf/src/view.ts, packages/sf/test/view.test.ts]
started: 2026-12-05 20:07
updated: 2026-12-05 20:18
branch: task/SBUX-0006-held-pr-data-in-view-ts-ci-state-review-verdict
base_sha: d341c6b649068ab8ca73b8fad2322d2c10aa3a08
pr: https://github.com/assisrafael/agentic-software-factory/pull/184
ci_seen: cc3e800b1dc6d51be9378fc9ae54164bb59eca6e
ci_state: green
review_verdict: approved
reviewed_sha: edee3db3561f0be8ef4bdaa7e0d596005c26107d
done_via: merged_by_dispatcher
---

# Held PR data in view.ts: CI state, review verdict, why held

## Goal
The view JSON lists every PR held for a human with what a person needs to decide.

## Details
Add a heldPrs list: task, PR link, CI state, last review verdict, and the reason it is held (merge: manual or the protected path matched), plus whether a release is already queued. Add a merge task action to taskAction using task merge, refusing what the command refuses.

## Acceptance criteria
view.test.ts covers a manual-held and a protected-path-held task, the CI and verdict fields, and the queued flag; the merge action runs task merge and passes its refusal through.

## Log

- 2026-12-05 20:07 dispatcher started builder in <worktree>
- 2026-12-05 20:11 decision: CI state is read from the task's ci_state field (written by the PR signals pass), not from GitHub; held = review + approved + (human_merge set or merge mode not auto)
- 2026-12-05 20:11 dispatcher pushed task/SBUX-0006-held-pr-data-in-view-ts-ci-state-review-verdict and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/184
- 2026-12-05 20:13 dispatcher started reviewer for cc3e800
- 2026-12-05 20:13 Diff matches Goal/Details: heldPrs (task, pr, ci, verdict, why, paths, queued), merge task action via releaseTask with refusals returned as messages, CLI usage updated, dist rebuilt. Scope clean.
- 2026-12-05 20:13 review approved (round 1), merging
- 2026-12-05 20:13 PR https://github.com/assisrafael/agentic-software-factory/pull/184 labeled approved
- 2026-12-05 20:13 merged main and pushed task/SBUX-0006-held-pr-data-in-view-ts-ci-state-review-verdict to PR https://github.com/assisrafael/agentic-software-factory/pull/184; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/agents/provenance.ts, packages/sf/src/agents/publish.ts, packages/sf/src/agents/repocmds.ts, packages/sf/src/agents/trailerhook.ts, packages/sf/src/lib.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:13 dispatcher started reviewer for edee3db
- 2026-12-05 20:17 Round 2: task's own changes (view.ts, view.test.ts) are unchanged since cc3e800; the new tip only merges main (#181 twins). typecheck, lint, test (694 pass), build:check all clean; no scope drift.
- 2026-12-05 20:17 review approved (round 1), merging
- 2026-12-05 20:17 PR https://github.com/assisrafael/agentic-software-factory/pull/184 labeled approved
- 2026-12-05 20:17 head of the landing queue (2 approved)
- 2026-12-05 20:18 PR https://github.com/assisrafael/agentic-software-factory/pull/184 (approved) merged into main on GitHub
- 2026-12-05 20:18 done: PR merged by the dispatcher
- 2026-12-05 20:18 removed worktree <worktree>

## Result

view.ts: buildView now returns heldPrs (task, project, pr, ci, verdict, why = 'merge: manual' or 'protected path' plus paths, queued from merge-release.json). Added a 'merge' task action (also usable as 'view merge <task>') that runs releaseTask, so its refusals pass through as the message. Test in view.test.ts covers a manual-held and a protected-path-held task, ci/verdict fields, the queued flag, an auto task excluded, and refusal pass-through. pnpm typecheck, lint, test (686 pass), build:check clean; dist rebuilt and committed.

## Review

### Round 1 (2026-12-05 20:13) - reviewer run b5361e6d

- **nit** `packages/sf/test/view.test.ts:252` The merge action test covers only refusals (no PR/branch, unknown task). The success path (task merge queues the release and returns its message) is not exercised here; it is covered by the merge command's own tests, so this is minor.

- **nit** `packages/sf/src/view.ts:479` heldPrs is derived from rows (human_merge or mergeMode != auto), which is a looser test than releaseTask (which also checks protectedHits on the live branch). An approved task whose branch changed since human_merge was set could be listed but refused; the refusal is passed through, so acceptable.

**Verdict: approved** (cc3e800)

### Round 2 (2026-12-05 20:17) - reviewer run d93807dc

**Verdict: approved** (edee3db)
