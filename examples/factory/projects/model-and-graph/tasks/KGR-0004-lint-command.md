---
status: done
repo: .
depends_on: [KGR-0003]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/lint.ts, packages/sf/src/projects.ts, packages/sf/commands/, packages/sf/test/, packages/sf/test/smoke.mjs, packages/sf/README.md]
started: 2026-12-04 03:31
updated: 2026-12-04 03:38
branch: task/KGR-0004-lint-command
base_sha: f14c114da29ee8cf6902633349e5186647654554
pr: https://github.com/assisrafael/agentic-software-factory/pull/107
ci_state: green
review_verdict: approved
reviewed_sha: 7f98a534b2763558a60da803e9bb5da5f5c05105
---

# `dispatch lint` validates tasks and projects against the registry

## Goal
Taxonomy and graph gaps: a typo or a dangling dependency is found before it stalls a task.

## Details
Add `dispatch lint [--json]` (and `/sf:lint`): errors for an unknown status/priority/verdict value, a malformed project id or task name, a task file in the wrong folder, duplicate ids, a `depends_on` that names no task, a dependency cycle, a `pr:` that is not a GitHub PR URL, a human task with a `repo`; warnings for unknown fields (with a "did you mean" for a near miss such as `depends-on`). Exit non-zero on errors. `project list` reuses the same checks. Run it on the sample factory in `pnpm smoke`.

## Acceptance criteria
- Tests with a fixture factory containing each error and warning; the sample factory lints clean.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 03:31 dispatcher started builder in <worktree>
- 2026-12-04 03:34 assumption: Core parser drops hyphenated keys, so lint reads the raw frontmatter block to warn on depends-on; unknown field = not in the registry at all (scope not enforced); ad hoc task names only need letters, digits, . _ -
- 2026-12-04 03:36 dispatcher started reviewer for 7f98a53
- 2026-12-04 03:37 Ran pnpm typecheck, lint, format:check, test (462 pass), build:check and smoke (lint of the sample factory exits 0, 'no problems'): all pass. dist/ is current, no mode changes, git status clean. Each error and warning in the Details is covered by test/lint.test.ts. Did not run lint against the live factory folder (command was denied).
- 2026-12-04 03:37 review approved (round 1), waiting for your merge
- 2026-12-04 03:38 PR https://github.com/assisrafael/agentic-software-factory/pull/107 labeled approved
- 2026-12-04 03:38 PR https://github.com/assisrafael/agentic-software-factory/pull/107 (approved) merged into main on GitHub
- 2026-12-04 03:38 done: PR merged by the dispatcher
- 2026-12-04 03:38 removed worktree <worktree>

## Result

Added dispatch lint [--json] and /sf:lint (src/lint.ts): errors for bad enum values, malformed project id/task name, wrong folder, duplicate ids, dangling depends_on, cycles, non-GitHub pr URL, human task with repo; warnings for unknown fields with did-you-mean. project list reuses the errors; smoke lints the sample factory (clean). New test/lint.test.ts with a fixture covering each case. typecheck, lint, format:check, test, build:check, smoke pass; dist committed; README updated.

PR: https://github.com/assisrafael/agentic-software-factory/pull/107

## Review

### Round 1 (2026-12-04 03:37) - reviewer run cdc60a0d

- **nit** `packages/sf/src/projects.ts:13` PROJECT_STATUSES is imported but no longer used after projectProblems() was replaced by lint() (only occurrence is the import). Typecheck and oxlint do not flag it; remove it.

- **info** The change edits packages/sf/src/, a human-only path in CODEOWNERS; the owner reviews this PR. The task's touches list declares these files, so it is in scope.

**Verdict: approved** (7f98a53)
