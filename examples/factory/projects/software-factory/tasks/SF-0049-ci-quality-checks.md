---
status: done
priority: high
repo: .
depends_on: [SF-0048]
touches: [.github/workflows/ci.yml]
started: 2026-12-02 11:23
updated: 2026-12-02 16:38
pr: https://github.com/assisrafael/agentic-software-factory/pull/18
branch: task/SF-0049-ci-quality-checks
base_sha: 807fd17aba8a2a57162ea904fc7aa7b9c896f515
review_verdict: approved
reviewed_sha: 1b3c7c855668a631621823caba99629e82ef7421
rework_round: 1
rework_reason: review
---

# CI: quality checks on every push and pull request

## Goal
Every pull request and every push to `main` runs lint, format check, typecheck, tests and the dist freshness check, and a failure is visible on the PR.

## Details
Add `.github/workflows/ci.yml` using the commands that already exist: pnpm (version from `packageManager`) and Node 26, `pnpm install --frozen-lockfile`, then `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check`, each its own named step so the failing one is clear. Triggers: `pull_request` and `push` to `main`. Minimal permissions (`contents: read`), a concurrency group that cancels superseded runs, the pnpm store cached. No deploy, release or secrets. Validate the file with `actionlint` if available, and run each command locally.

## Acceptance criteria
- The workflow parses, lists the five checks as separate steps, and each command passes locally.
- The Result says how to make the checks required for merging (branch protection is a human step in the repo settings).

## Log

- 2026-12-02 11:21 dispatcher started builder in <worktree>
- 2026-12-02 11:40 assumption: `pnpm lint` / `pnpm format:check` do not exist on main yet (SF-0048 in review); those steps fail until SF-0048 merges. actionlint unavailable; YAML parsed with PyYAML.
- 2026-12-02 11:40 merged origin/main into the branch (dist was stale on the old base); typecheck, test, build:check pass locally. PR opened, status review.
- 2026-12-02 11:22 dispatcher started reviewer for 54c162a
- 2026-12-02 11:23 review requested changes, sent back for rework round 1 of 2
- 2026-12-02 11:23 dispatcher started builder in <worktree>

- 2026-12-02 11:50 rework 1: Result section was already filled (branch protection steps). Lint/format:check scripts still come only from SF-0048 (approved, PR #14, unmerged); builders cannot edit depends_on, so the dispatcher/planner must add `depends_on: [SF-0048]` or merge SF-0048 first. Merged origin/main; typecheck, test, build:check pass.
- 2026-12-02 11:23 dispatcher started reviewer for 1b3c7c8
- 2026-12-02 11:24 review approved (round 2), waiting for your merge
- 2026-12-02 11:24 PR https://github.com/assisrafael/agentic-software-factory/pull/18 labeled approved
- 2026-12-02 11:24 paused by hand: no resolver or merge until the human puts it back to `review` (SF-0048 awaits the human PR comment feature; SF-0049 waits for SF-0048)
- 2026-12-02 16:29 back in review by hand (the pause is over)
- 2026-12-02 16:38 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 16:38 done: PR merged
- 2026-12-02 16:38 removed worktree <worktree>

## Result
PR https://github.com/assisrafael/agentic-software-factory/pull/18 adds `.github/workflows/ci.yml` (Lint, Format check, Typecheck, Test, Dist is up to date as separate steps). Merge SF-0048 first so lint and format:check exist.

To make the checks required: GitHub repo Settings → Branches (or Rules → Rulesets) → add a rule for `main` → enable "Require status checks to pass before merging" → select the `checks` job (workflow CI) → save. Run the workflow once first so the check name is listed.

## Review

### Round 1 (2026-12-02 11:22) - changes_requested

- **must-fix** `.github/workflows/ci.yml:31-35`: the Lint and Format check steps call `pnpm lint` and `pnpm format:check`, which do not exist in `package.json` on this branch (or on origin/main). Acceptance criterion "each command passes locally" is unmet, and CI would fail on every PR and push to main. Output:
  - `pnpm lint` -> `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL × Command "lint" not found`
  - `pnpm format:check` -> `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL × Command "format:check" not found`
  The log says this waits on SF-0048, but `depends_on: []`. Add `depends_on: [SF-0048]` (and merge after it) or rebase onto SF-0048 once merged.
- **must-fix** task file `## Result`: still `...`. The criterion requires it to explain how to make the checks required (branch protection: Settings > Branches > rule for `main` > require status check "checks", the job name).
- Passing locally: `pnpm typecheck`, `pnpm test` (fail 0), `pnpm build:check` (no dist diff). `git status` clean.
- nit: `.github/workflows/ci.yml:14`: concurrency group `ci-${{ github.workflow }}-...` is fine; the status-check name will be `checks` (job id), consider `name: Checks` for clarity.
- nit: `actionlint` unavailable; YAML otherwise looks valid. Scope is fine: against `origin/main` the PR touches only `ci.yml` (the larger diff from the old base comes from the merge of main).

### Round 2 (2026-12-02 11:23) - approved

- Checks on 1b3c7c8: `pnpm typecheck` passes; `pnpm test` 69 pass, 0 fail; `pnpm build:check` no dist diff; `git status` clean.
- Round 1 items resolved: `depends_on: [SF-0048]` is now set, and `## Result` explains the branch-protection steps (require the `checks` status check).
- nit: `pnpm lint` still fails here (`× Command "lint" not found`) and `format:check` is likewise absent, because SF-0048 (PR #14) is unmerged. Expected given the dependency; do not merge this PR before SF-0048, or CI fails on every run.
- nit: `.github/workflows/ci.yml:16`: consider `name: Checks` on the job so the required-check name reads cleanly.
- Scope: against `origin/main` the PR touches only `ci.yml` (the wider diff from the old base is the merged main).
