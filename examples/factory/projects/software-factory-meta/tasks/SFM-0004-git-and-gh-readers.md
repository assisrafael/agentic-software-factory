---
status: todo
repo: .
depends_on: [SFM-0001]
touches: [packages/meta/src/data/git/, packages/meta/test/data/git/, packages/meta/test/fixtures/git/]
---

# Readers for git history, merged PRs and CI runs

## Goal
Read-only functions that return the merge history of the repo's base branch, the merged PRs with their files, and the CI runs on `main`, so the quality and review reports can link later events to earlier merges.

## Details
- Run `git` and `gh` through one small injectable command runner (with a timeout), so tests feed recorded output from fixtures and never need network or a real repo. Only read commands (`git log`, `git show`, `gh pr list/view`, `gh run list`, `gh api` GETs).
- Provide: commits on the base branch (sha, date, subject, body, parents, files changed); merged PRs (number, title, merge commit, merged-at, branch, files, body, labels); CI runs on `main` (head sha, conclusion, created-at, workflow). Map a PR to its task id through the `task/<name>` branch and the PR title when possible.
- Every function returns either data or an `unavailable` reason (`gh` missing, not authenticated, no remote, rate limit) in the shape defined by the shared report format (`packages/meta/src/report/`, a sibling task). Until that exists on `main`, define a minimal local `Unavailable` type and say so in the Log; do not import files that are not merged.
- Parameters: repo folder (default the workspace root) and a `since` date.
- Fixtures in `packages/meta/test/fixtures/git/`: recorded command outputs for a few merged PRs, a revert commit, a follow-up fix commit that names an earlier PR number, and a red then green `main` CI run.
- Never write to the repo or GitHub.

## Acceptance criteria
- Tests with the fixtures check the parsed commits, PRs, files and CI runs, and the task-id mapping.
- A runner that fails (`gh` not found, non-zero exit) yields an `unavailable` result with a reason, not an exception.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.
