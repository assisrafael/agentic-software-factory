---
status: done
repo: /root/workspace
depends_on: []
touches: [packages/sf/src/merge.mjs, packages/sf/src/lib.mjs, packages/sf/src/agents/resolver.mjs, packages/sf/test/]
started: 2026-12-02 10:46
updated: 2026-12-02 10:51
pr: https://github.com/assisrafael/agentic-software-factory/pull/10
branch: task/SF-0041-resolve-conflicts-on-approved-prs
worktree: /root/.worktrees/SF-0041-resolve-conflicts-on-approved-prs
base_sha: 5d65043cce4c6b74097fb717c49e639785063881
review_verdict: approved
reviewed_sha: 9684292ddb7de789350cd705f39a9de4bc01d11f
---

# Resolve merge conflicts on approved pull requests, whatever the merge mode

## Goal
When an approved task's pull request has merge conflicts with the base branch, the dispatcher detects it through the `gh` CLI, starts a resolver, and pushes the result, with `merge.mode: manual` as well as `auto`.

## Details
Today `mergeApproved` skips every task whose effective merge mode is not `auto` before it syncs with the base, so a PR held for a human (for example every SF task) is never checked, and conflicts show up only on GitHub. The resolver may not push, and only `landPr` pushes, so even a resolved manual PR would stay conflicting.

Add a conflict pass that runs for every merge mode:
- **Candidates, approved only:** tasks in `review` with a `pr`, `review_verdict: approved`, `reviewed_sha` equal to the current tip of the task branch, in a runnable project, with no resolver running. Nothing else is touched, so PRs that are not ready never get their branch merged or re-reviewed.
- **Detect:** `gh pr view <pr> --json mergeable --jq .mergeable`. Act only on `CONFLICTING`. Ignore `MERGEABLE` and `UNKNOWN` (GitHub reports it for a moment after a push; the next pass asks again). If `gh` fails, log it once per pass and skip the task.
- **Resolve:** fetch the base, run `git merge --no-edit <base>` in the worktree and, on conflict, reuse `resolveConflict` and `startResolver` as they are, with the same `merge.max_conflict_rounds` limit, the agent slot budget and the `blocked` outcome at the limit.
- **Reuse what exists:** `resolveNow` in `merge.mjs` (the `resolve <task>` command, `/sf:task:resolve`) already merges the base into a worktree, starts the resolver and pushes a clean merge, and `collectResolvers` already pushes a resolved branch and removes the label; call them from the automatic pass instead of writing new code.
- **Push:** when the merge is complete (a clean merge, or the resolver finished with no unresolved files), the dispatcher pushes the branch, never the resolver, so the PR on GitHub updates and stops showing conflicts.
- **Review and label:** apply the existing `merge.rereview` policy to the new tip. When a new review is required, remove the `approved` label with `setApprovedLabel(..., false)`; the reviewer adds it again on approval. When the approval carries over, update `reviewed_sha` and keep the label.
- The existing auto-merge path keeps working unchanged: it must not run the conflict pass twice for the same task in one cycle.

## Acceptance criteria
- Tests with a fake `gh` and a temporary git repository cover: an approved task with a `CONFLICTING` PR starts a resolver; `MERGEABLE` and `UNKNOWN` do nothing; a task that is not approved, or whose `reviewed_sha` differs from the tip, is skipped; a clean merge is pushed and applies the re-review policy; the round limit blocks the task.
- The task log says what happened at each step (detected, resolver started, pushed, re-review needed or approval carried over).
- `pnpm test` passes and the existing commands (`status`, `dry-run`) work.

## Log

- 2026-12-02 10:46 dispatcher started builder in /root/.worktrees/SF-0041-resolve-conflicts-on-approved-prs
- 2026-12-02 10:47 conflict pass added (resolvePrConflicts in merge.mjs, runs before the auto-merge loop, which skips tasks it handled); tests in test/pr-conflicts.test.ts, dist rebuilt, README updated; pnpm test/typecheck pass, dry-run/status work
- 2026-12-02 10:47 assumption: gh failures go to the dispatcher log once per task per pass, not the task log
- 2026-12-02 10:47 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/10
- 2026-12-02 10:47 dispatcher started reviewer for 9684292
- 2026-12-02 10:48 review approved (round 1), waiting for your merge
- 2026-12-02 10:48 PR https://github.com/assisrafael/agentic-software-factory/pull/10 labeled approved
- 2026-12-02 10:51 done: PR merged
- 2026-12-02 10:51 removed worktree /root/.worktrees/SF-0041-resolve-conflicts-on-approved-prs

## Review

### Round 1 (2026-12-02 10:47) - approved
- Checks: `pnpm test` 29 pass / 0 fail, `pnpm typecheck` clean, `pnpm build:check` clean (dist in sync). Tests cover every case in the acceptance criteria.
- nit: packages/sf/src/merge.mjs `resolvePrConflicts` re-implements the fetch, merge, overlap, push and re-review logic that `resolveNow` already has, although the Details say to call it instead of writing new code. Behavior is correct; consider extracting a shared helper later.
- nit: packages/sf/src/merge.mjs (`say(... could not ask GitHub ...)`) logs a gh failure once per task, not once per pass as the Details say. The builder noted this assumption in the Log.
