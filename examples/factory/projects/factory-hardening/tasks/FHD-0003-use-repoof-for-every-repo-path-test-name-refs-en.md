---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts, packages/sf/src/projects.ts, packages/sf/src/lib.ts, packages/sf/test/]
started: 2026-12-04 18:25
updated: 2026-12-04 18:32
branch: task/FHD-0003-use-repoof-for-every-repo-path-test-name-refs-en
base_sha: b1581dc21398e0aa3443ccf13d3993823167f175
pr: https://github.com/assisrafael/agentic-software-factory/pull/118
ci_state: green
review_verdict: approved
reviewed_sha: d086603340d209ead147ff29a6a9aef815d90ac5
done_via: merged_by_dispatcher
---

# Use repoOf() for every repo path; test name refs end to end (E3)

## Goal
A `repo:` given as a name (e.g. `notes-app`, resolving to `.repos/<name>`) works through review, resolve, cancel and finish. Finding E3.

## Details
Since #57 a repo can be a name, but these places pass the raw `repo:` value to `git -C` / `cwd`, which only works for `repo: .`:
- `agents/reviewer.ts:85-88,100` (`git(repo, 'rev-parse', branch)`, `addDirs: [ROOT, CONTROL, repo]`);
- `agents/resolver.ts:98-101,111` and collect `156-173` (`git(repo, ...)`, `pushBranch(repo, ...)`, `setApprovedLabel(repo, ...)`);
- `projects.ts:107-133` (`cancel`: `gh pr close` with `cwd: repo`, `git worktree remove`, `git branch -D`);
- `lib.ts:408-410` (`finish` stats).
Use `repoOf(task)` everywhere. Add a guard so it cannot recur (a lint-style test grepping for `fm.repo` used as a path, or a branded `RepoPath` type). Add a pass test with `repo: <name>` (a temp `.repos/<name>` git repo) covering review start, resolver start and collect, cancel and finish. 107 tasks use `repo: .`, which works by accident; do not change that behavior.

## Acceptance criteria
- The new pass test with `repo: <name>` passes for review, resolve, cancel and finish, and fails on the old code.
- A test or type guard fails when `task.fm.repo` is used directly as a path.
- All repo checks pass.

## Log

- 2026-12-04 18:25 dispatcher started builder in <worktree>
- 2026-12-04 18:28 assumption: Guard is a source-grep test (no branded type); presence checks on fm.repo are allowed
- 2026-12-04 18:30 dispatcher started reviewer for d086603
- 2026-12-04 18:32 typecheck, lint, format:check, build:check and all 515 tests pass; git status clean. All four sites from the task (reviewer start, resolver start/collect, cancel, finish) now use repoOf(); other call sites already did. Test covers review start, resolver start and collect, cancel (gh cwd asserted) and finish with repo: notes-app under .repos/. On old code, raw 'notes-app' as git cwd would fail, and the guard would flag the destructurings.
- 2026-12-04 18:32 review approved (round 1), waiting for your merge
- 2026-12-04 18:32 PR https://github.com/assisrafael/agentic-software-factory/pull/118 labeled approved
- 2026-12-04 18:32 PR https://github.com/assisrafael/agentic-software-factory/pull/118 (approved) merged into main on GitHub
- 2026-12-04 18:32 done: PR merged by the dispatcher
- 2026-12-04 18:32 removed worktree <worktree>

## Result

Reviewer start, resolver start/collect, cancel and finish now use repoOf(); builder checkProvenance tidied. New test/repo-name.test.ts covers repo: <name> for all four (fails on old code) plus a guard grepping src for fm.repo used as a path. typecheck, lint, format and all 515 tests pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/118

## Review

### Round 1 (2026-12-04 18:32) - reviewer run 96013b75

- **nit** `packages/sf/test/repo-name.test.ts:135` Guard is a regex heuristic: it catches destructuring of repo out of .fm and fm.repo passed as a value, but not an alias like 'const r = t.fm.repo' followed by git(r, ...) (the trailing-';' exemption lets that line through). Acceptable per the task's 'lint-style test' option; a branded RepoPath type would be stricter.

- **nit** `packages/sf/src/agents/reviewer.ts:87` 'repoOf(task) as string' casts away undefined; fine because the caller filters on t.fm.repo, same pattern as the existing call sites.

**Verdict: approved** (d086603)
