---
status: done
repo: .
depends_on: [GOV-0001]
touches: [packages/sf/src/merge.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:19
updated: 2026-12-03 23:24
branch: task/GOV-0003-rereview-on-sensitive-paths
base_sha: 9cebd65ce7cbf07ad262d04a5a5346afc41a75a9
pr: https://github.com/assisrafael/agentic-software-factory/pull/95
ci_state: green
review_verdict: approved
reviewed_sha: cb4c93f28780119ed656e2e3774cdd1627b707ef
---

# A synced branch is always re-reviewed when sensitive files changed on the other side

## Goal
Gap 4 of docs/GUARDRAILS.md: the approval carry-over of `merge.rereview: overlap` is not used where a semantic conflict would matter.

## Details
`rereview: overlap` keeps an approval after a clean sync when no file changed on both sides, which hides semantic conflicts.

- New `merge.rereview_paths` (globs, default `packages/*/src/**`): when the base side of a sync changed any file matching them, the new tip needs a new review even without a both-sides overlap.
- The Log line says which path forced it.
- Document the decision (what is accepted and what is not) in README "Merging" and docs/GUARDRAILS.md.

## Acceptance criteria
- Tests: a base change under a matching path forces a review, one outside does not, an empty list restores today's behavior.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 23:19 dispatcher started builder in <worktree>
- 2026-12-03 23:21 assumption: rereview_paths applies only with rereview: overlap (always already re-reviews; never is an explicit opt-out); only base-side changes are matched
- 2026-12-03 23:22 dispatcher started reviewer for cb4c93f
- 2026-12-03 23:24 Checked: lint, format:check, typecheck, test (393 pass), smoke, build:check all pass; git status clean. globRe matches packages/sf/src/x.ts for the default glob. Assumption (rereview_paths only with overlap, base-side only) is documented in README and GUARDRAILS gap 4.
- 2026-12-03 23:24 review approved (round 1), waiting for your merge
- 2026-12-03 23:24 PR https://github.com/assisrafael/agentic-software-factory/pull/95 labeled approved
- 2026-12-03 23:24 PR https://github.com/assisrafael/agentic-software-factory/pull/95 (approved) merged into main on GitHub
- 2026-12-03 23:24 done: PR merged by the dispatcher
- 2026-12-03 23:24 removed worktree <worktree>

## Result

Added merge.rereview_paths (default packages/*/src/**): with rereview: overlap, a base-side change to a matching file forces a new review, and the Log names the path. Config types, defaults, example config and README/GUARDRAILS gap 4 updated; 3 tests added (match, no match, empty list). lint, format:check, typecheck, test (393), smoke and build:check pass; dist committed.

PR: https://github.com/assisrafael/agentic-software-factory/pull/95

## Review

### Round 1 (2026-12-03 23:24) - reviewer run a99e5e80

- **nit** `packages/sf/src/merge.ts:215` Unrelated reformatting: the SyncResult type, the synced event payload and two setFields calls in sendBackRed were expanded to multi-line with no content change. Harmless (oxfmt accepts both), but it is noise in a human-only path; revert those hunks if convenient.

**Verdict: approved** (cb4c93f)
