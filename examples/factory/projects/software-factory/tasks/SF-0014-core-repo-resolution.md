---
status: done
repo: .
depends_on: [SF-0013]
touches: [packages/core/src/]
started: 2026-12-02 17:28
updated: 2026-12-02 17:47
pr: https://github.com/assisrafael/agentic-software-factory/pull/27
branch: task/SF-0014-core-repo-resolution
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 224779c40fab6cb59ec26ff750fad8adbcebbc83
conflict_round: 1
---

# Core: resolve a task's repo reference

## Goal
A `repo:` value is resolved to a local path in one tested place.

## Details
Add `resolveRepo(ref, workspaceRoot)` to core: a bare name is `<workspaceRoot>/.repos/<name>`, a GitHub URL (`https://github.com/<owner>/<name>`, optionally `.git`, or `git@github.com:...`) maps to `.repos/<name>`, an absolute path is used as is. It returns the path plus whether it exists and is a git repo, and an error message that says what to do (clone it, or fix the name) when it does not. It never clones. Unit tests for each form, trailing slashes and missing repos.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-02 17:28 dispatcher started builder in <worktree>
- 2026-12-02 17:40 assumption: a git repo is a path with a `.git` entry; refs like `a/b` or non-GitHub URLs are reported as invalid
- 2026-12-02 17:40 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/27
- 2026-12-02 17:29 dispatcher started reviewer for 444f5ed
- 2026-12-02 17:30 review approved (round 1), waiting for your merge
- 2026-12-02 17:30 PR https://github.com/assisrafael/agentic-software-factory/pull/27 labeled approved
- 2026-12-02 17:30 PR https://github.com/assisrafael/agentic-software-factory/pull/27 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 17:30 merging the base branch conflicted in packages/core/src/index.ts; started a resolver (round 1 of 5)
- 2026-12-02 17:30 conflicts resolved at 224779c; the new tip gets a new review
- 2026-12-02 17:31 pushed task/SF-0014-core-repo-resolution to PR https://github.com/assisrafael/agentic-software-factory/pull/27
- 2026-12-02 17:31 dispatcher started reviewer for 224779c
- 2026-12-02 17:31 review approved (round 1), waiting for your merge
- 2026-12-02 17:31 PR https://github.com/assisrafael/agentic-software-factory/pull/27 labeled approved
- 2026-12-02 17:46 resolve requested by hand: merged origin/main cleanly into the branch (3b2791b); the new tip gets a new review
- 2026-12-02 17:46 pushed task/SF-0014-core-repo-resolution; the approved label is off until the new tip is approved
- 2026-12-02 17:47 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 17:47 done: PR merged
- 2026-12-02 17:47 removed worktree <worktree>

## Result
`resolveRepo(ref, workspaceRoot)` added to core (`packages/core/src/repos/`), tested, typecheck/test/build pass, `dist/` committed. PR #27.

## Review

### Round 1 (2026-12-02 17:29) - approved
- Checks: `pnpm typecheck`, `pnpm test` (105 pass, 0 fail), `pnpm build:check` (dist up to date) all pass.
- Acceptance criteria and Details met: all ref forms, trailing slashes, missing repos, no cloning; tests cover each.
- nit: `packages/core/src/repos/resolve.ts` exports `repoPathFor` (and its inline return type) though the task only asks for `resolveRepo`; consider keeping it internal.
- nit: a `.git` check via `existsSync` accepts a `.git` file (worktrees), which is fine, but the ResolvedRepo doc says "entry"; consistent, no action.
- 2026-12-02 resolver: packages/core/src/index.ts conflict resolved by keeping main's single-quote style (oxfmt) plus this task's `export * from './repos/index.ts'`; reformatted the repos files to match; typecheck, lint, format and tests pass.

### Round 1 (2026-12-02 17:31) - approved
- Checks at 224779c: `pnpm typecheck`, `pnpm test` (124 pass, 0 fail), `pnpm lint`, `pnpm format:check`, `pnpm build:check` (dist up to date) all pass; worktree clean afterwards.
- Goal, Details and acceptance criteria met: bare name, GitHub https/ssh URL (with `.git`, trailing slashes), absolute path, existence and git checks, actionable errors, no cloning; `packages/core/test/repos.test.ts` covers each form.
- nit: `packages/core/src/repos/resolve.ts:23` exports `repoPathFor` (already noted in the earlier round); could stay internal.
- nit: the merge from main brought changes to `SF-0012-ts-view-watch.md` and `SF-0048-lint-and-format.md` into the branch diff; they are main's versions, not edits by this task, so no action beyond making sure the merge keeps the control copies.
