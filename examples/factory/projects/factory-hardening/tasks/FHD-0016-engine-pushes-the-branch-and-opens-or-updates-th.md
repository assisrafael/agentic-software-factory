---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/rules.ts, packages/sf/src/journal.ts, packages/sf/src/pass.ts, packages/sf/src/lib.ts, packages/sf/src/sf-builder.ts, packages/sf/src/merge.ts, packages/sf/test/, docs/GUARDRAILS.md, packages/sf/README.md]
started: 2026-12-04 22:31
updated: 2026-12-04 22:37
branch: task/FHD-0016-engine-pushes-the-branch-and-opens-or-updates-th
base_sha: d431d01c4fbe324f0badfafb5ca3d1631e692e04
review_verdict: approved
reviewed_sha: 281789c39ee8c28d441f96d43eb74356539d9317
rework_round: 1
rework_reason: review
pr: https://github.com/assisrafael/agentic-software-factory/pull/132
ci_state: green
done_via: merged_by_dispatcher
---

# Engine pushes the branch and opens or updates the PR after result (W1, C12, S4, S5)

## Goal
The builder only commits; the engine normalises provenance, pushes, creates or updates the PR and records `pr` itself. Findings W1, C12, S4, S5.

## Details
Today the builder pushes, runs `gh pr create` and reports the URL (`builder.ts:68-71`); pushed commits with bad trailers can no longer be normalised (`checkProvenance` rewrites only unpushed ones, `builder.ts:184-204`). Evidence: 9 of 23 CI send-backs were deterministic (Format 4, Dist 3, Trailer 2), plus 3 human interventions (GOV-0008, GOV-0010, KGR-0008).
- After `sf-builder result` is applied (builder exited, task in `review`), the engine runs the provenance normaliser, `git push` (existing `pushBranch`), then `gh pr create --title <task title> --body <Result + assumptions + link to the task file>` or `gh pr edit` when a PR exists, and records `pr` itself. A failed push or PR creation is a logged retryable failure, not an agent matter. Respect `git.open_pr`.
- Drop `--pr` from the journal `result` verb (`journal.ts:211`, `ROLE_REGISTRY`) and from the builder prompt and `rules.ts`; an old `--pr` is ignored, never trusted (C12: README:374 claims `pr` is not trusted).
- S4: before writing a `pr`, verify with `gh pr view <pr> --json headRefName,baseRefName,isCrossRepository` that it is `task/<name>` against the base in the factory's repo.
- S5: `## Result` text passes through `redact()` (`journal.ts:206`).
- Update README (Builders section, journal table, line 374) and GUARDRAILS (C12) in this change. The fixups step is the next task: leave a clear hook point before the push.

## Acceptance criteria
- Tests: a builder `result` leads to push and PR creation by the engine (fake `gh`/`git` remote); a rework updates the PR instead of creating one; a PR from another head/base is refused; `## Result` is redacted.
- Builder prompt no longer mentions pushing or `gh pr create`. `pnpm smoke` passes. All repo checks pass.

## Log

- 2026-12-04 22:24 dispatcher started builder in <worktree>
- 2026-12-04 22:28 assumption: A failed push/PR call is logged once and retried each pass (builder record kept); an existing open PR for the branch is adopted rather than duplicated.
- 2026-12-04 22:28 dispatcher started reviewer for a046449
- 2026-12-04 22:31 Checks run: typecheck, lint, format:check, test (565 pass), build:check, smoke all pass.
- 2026-12-04 22:31 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 22:31 dispatcher started builder in <worktree>
- 2026-12-04 22:34 decision: Nits left as is: closed-PR adoption, retry cap and the human-only core fields.ts/docs wording (owner to update writtenBy for pr)
- 2026-12-04 22:35 dispatcher started reviewer for 281789c
- 2026-12-04 22:37 Round 1 must-fix resolved: startReviews and prSignals now hold while a builder record exists. Round 1 nits (closed-PR adoption, retry cap, core fields.ts/docs wording) were declined by the builder and are still nits. Checks: typecheck, lint, format:check, test (566 pass), build:check, smoke all pass.
- 2026-12-04 22:37 review approved (round 2), merging
- 2026-12-04 22:37 PR https://github.com/assisrafael/agentic-software-factory/pull/132 labeled approved
- 2026-12-04 22:37 PR https://github.com/assisrafael/agentic-software-factory/pull/132 (approved) merged into main on GitHub
- 2026-12-04 22:37 done: PR merged by the dispatcher
- 2026-12-04 22:37 removed worktree <worktree>

## Result

Fixed must-fix: review and merge now skip a task while a builder record (dead or alive) exists, so an unpublished branch is never reviewed or fast-forwarded locally. Added a test for a dead builder record. Full suite passes (566).

PR: https://github.com/assisrafael/agentic-software-factory/pull/132

## Review

### Round 1 (2026-12-04 22:31) - reviewer run 0294abc5

- **must-fix** `packages/sf/src/agents/builder.ts:216` When publishTask fails, collectBuilders returns early and keeps the dead builder record "until it succeeds", but nothing else treats that record as a hold. startReviews skips only when a *reviewer* record exists or an agent is *alive* (reviewer.ts:251, lib.ts taskAgentAlive uses isAlive), and the merge pass checks live('builders') = isAlive (merge.ts:48,53). So with a persistent push/gh failure the task (status review, no `pr`) is still reviewed, and once approved merge.ts:575 takes the `!t.fm.pr` branch and fast-forwards the base locally, bypassing the PR and CI that open_pr: true promises. Hold review and merge while an unpublished builder record exists (e.g. skip tasks that have a builders record and open_pr is on), and add a test for it; the new tests only exercise publishTask directly, not collectBuilders retry/keep-record behaviour.

- **nit** `packages/sf/src/agents/publish.ts:92` gh pr view <branch> also returns closed or merged PRs; such a PR would be adopted and then gh pr edit'd, and recorded as pr. Restrict to an open PR (e.g. gh pr list --head <branch> --state open) or check state.

- **nit** `packages/core/src/tasks/fields.ts:198` writtenBy still says 'builder (`sf-builder result --pr`)' (also docs/FIELDS.md:27); pr is now written by the engine. Core src is human-only, so flag for the owner rather than change silently.

- **nit** `packages/sf/src/agents/publish.ts:131` A failing push/gh call is retried every pass forever with no backoff or cap (log line deduped by appendLogOnce) and does not feed recovery.max_retries or the circuit breaker; consider bounding it.

**Verdict: changes_requested** (a046449)

### Round 2 (2026-12-04 22:37) - reviewer run 3d1cd102

- **nit** `packages/sf/src/merge.ts:560` mergeApproved still guards with live('builders', ...) while prSignals and startReviews now use any builders record. Review is held so an approved verdict at the tip cannot exist for an unpublished branch, so this is not a live bug, but using the same record check here would make the hold explicit and consistent.

- **nit** `packages/sf/test/control-guard.test.ts:361` The new test covers the reviewer hold only. The prSignals hold and collectBuilders keeping the record on a failed publish (and ending it on success) are not tested.

**Verdict: approved** (281789c)
