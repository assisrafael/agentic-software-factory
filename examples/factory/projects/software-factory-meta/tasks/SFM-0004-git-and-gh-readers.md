---
status: done
repo: .
depends_on: [SFM-0001]
touches: [packages/meta/src/data/git/, packages/meta/test/data/git/, packages/meta/test/fixtures/git/]
started: 2026-12-03 14:07
updated: 2026-12-03 14:12
pr: https://github.com/assisrafael/agentic-software-factory/pull/72
branch: task/SFM-0004-git-and-gh-readers
base_sha: 3482105a6bcc4d03b76890d27f62ff749f698dde
ci_state: green
review_verdict: approved
reviewed_sha: 8854de07c24d5534ac166a95cd26a7d0400e796a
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

## Log

- 2026-12-03 14:07 dispatcher started builder in <worktree>
- 2026-12-03 14:09 builder: implemented readers in packages/meta/src/data/git/; PR #72; typecheck, lint, format:check, test, build:check pass
- 2026-12-03 14:09 builder: packages/meta/src/report/ is not on main, so a minimal local `Unavailable`/`Result` type lives in types.ts (swap for the shared one later)
- 2026-12-03 14:11 dispatcher started reviewer for d9f54a1
- 2026-12-03 14:12 review approved (round 1), waiting for your merge
- 2026-12-03 14:12 PR https://github.com/assisrafael/agentic-software-factory/pull/72 labeled approved
- 2026-12-03 14:12 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-03 14:12 PR https://github.com/assisrafael/agentic-software-factory/pull/72 (approved) merged into main on GitHub
- 2026-12-03 14:12 done: PR merged by the dispatcher
- 2026-12-03 14:12 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 14:11) - approved

Checks, run in the worktree at d9f54a1: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build:check` all exit 0; `pnpm test` passes (242 tests, 0 fail). `git status` clean afterwards. Acceptance criteria are met: fixture tests cover commits (revert, follow-up naming #12), PRs with files and labels, the task-id mapping (branch, title, none), the red/green CI runs, and runner failures (ENOENT, auth, no remote, rate limit, non-zero exit, thrown, bad JSON) return `unavailable`. The change touches only the declared `touches` paths; the local `Unavailable` type is noted in the Log.

No must-fix. Nits:

- nit, `packages/meta/src/data/git/runner.ts:6`: the read-only allow-list has holes. `git remote` is allowed, so `git remote add|remove|set-url` would pass. Drop `remote` (nothing uses it). The `gh api` check also misses the attached forms `--method=POST` and `-XPOST`, and `gh api graphql` posts by default.
- nit, `packages/meta/src/data/git/runner.ts:5`: `git log` accepts `--output=<file>`, which writes. Nothing passes it today, so this only matters if the guard is meant as a security boundary.
- nit, `packages/meta/src/data/git/runner.ts:6`: `TIMEOUT_MS` is a fixed 120 s, so `dispatcher.command_timeout_seconds` is not honored. Acceptable for a separate package, but an optional `timeoutMs` in `opts` would make it testable. No test covers the timeout path (`killed` to "timed out").
- nit, `packages/meta/src/data/git/runner.ts:52`: the `authentication` regex can also match unrelated git stderr and then report `gh not authenticated` for a `git` call. Apply it to `cmd === 'gh'` only.
- nit, `packages/meta/src/data/git/index.ts:51`: the title fallback `\b[A-Z][A-Z0-9]*-\d+\b` matches non-task tokens such as `UTF-8` or `CVE-2024`. The project ids are 2 to 6 capital letters followed by 4 digits, so `[A-Z]{2,6}-\d{4}` is tighter.
- nit, `packages/meta/src/data/git/index.ts:77` and `:111`: `--limit 500` silently truncates. `gh pr list --json files` also caps files per PR, so `files` can be incomplete for large PRs. A comment would do.
- nit, `packages/meta/src/data/git/index.ts:34`: `readCommits` defaults the branch to the literal `main`, whereas the Goal says "base branch" (`git.base_branch` can differ). Fine while callers can pass `branch`.
