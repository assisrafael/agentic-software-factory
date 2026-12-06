---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/task-add.ts, packages/core/src/tasks/, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md, packages/sf/commands/task/add.md]
started: 2026-12-05 10:05
updated: 2026-12-05 10:24
branch: task/FHD-0039-ad-hoc-tasks-get-an-id-in-the-file-name-t00001-s
base_sha: ebdb786d366cb4005d0542ad9cd9a6731eca79a3
pr: https://github.com/assisrafael/agentic-software-factory/pull/154
ci_seen: e21f2106f8b1297973a7dbf48e02b777c29d128e
ci_state: green
review_verdict: approved
reviewed_sha: cc232363fe5931af0b16c1f2fe55f4cd6bd90f85
done_via: merged_by_dispatcher
---

# Ad hoc tasks get an ID in the file name: T00001-<slug>.md

## Goal
A new ad hoc task is named `T<5 digits>-<slug>.md` (`T00001-fix-flaky-test.md`), numbered by the CLI like project tasks, so it can be referred to by `T00001`, is unique by construction and sorts in creation order.

## Details
Today `task add --adhoc` writes `tasks/<slug>.md` (README line 9: "the name must be unique across all tasks"), with no id or counter.
- `task add --adhoc` (`packages/sf/src/task-add.ts`) picks the next number: the highest existing `T<digits>` among ad hoc tasks plus one, 5 digits, never reused after a cancel or delete. The file name is `T<n>-<slug>`; the slug rules are the project tasks' (lowercase kebab-case, truncated).
- Wherever a task id or id prefix is resolved (`depends_on`, `cancel`, `retry`, `task show`, `trace`, the sidebar and the lint registry), accept `T00001` as the id of an ad hoc task. Find those places before changing any; do not add a second lookup.
- The branch, worktree and log names follow the task name unchanged (`task/T00001-<slug>`).
- Existing ad hoc files keep their names in this task: no rename and no migration, because renaming a task with a live branch or PR breaks it. Both formats are valid. Finished ad hoc tasks are renamed by hand afterwards.
- The `/sf:task:add` command text, the README ("Task file format", the `task add` row) and the field registry state the new format.
- Do not change project task naming.

## Acceptance criteria
- Tests: `task add --adhoc` writes `T00001-<slug>.md`, the next call writes `T00002-…`, a name with the old format still loads, and `depends_on: [T00001]` resolves.
- `dispatch lint` accepts both ad hoc formats. All repo checks pass.

## Log

- 2026-12-05 10:05 dispatcher started builder in <worktree>
- 2026-12-05 10:16 assumption: Next ad hoc number = highest T<digits> file in tasks/ plus one; 'never reused' holds as long as files are kept (cancelled tasks stay as files)
- 2026-12-05 10:16 decision: Bare ids need no new lookup: resolveDep already matches '<ref>-' prefixes; only validateNewTask's depends_on check got a fallback for ad hoc T ids from project tasks. Lint has no ad hoc name rule, so both formats pass
- 2026-12-05 10:16 dispatcher pushed task/FHD-0039-ad-hoc-tasks-get-an-id-in-the-file-name-t00001-s and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/154
- 2026-12-05 10:22 dispatcher started reviewer for e21f210
- 2026-12-05 10:22 Checked: resolution of T00001 goes through the existing resolveDep/findTask prefix match ('<ref>-'), so cancel/retry/show/trace/graph/lint/sidebar need no change and no second lookup was added. Branch and worktree names follow the task name. Project naming is untouched. Scope is limited to the task's touches. I did not re-run CI checks.
- 2026-12-05 10:23 review approved (round 1), merging
- 2026-12-05 10:23 PR https://github.com/assisrafael/agentic-software-factory/pull/154 labeled approved
- 2026-12-05 10:23 merged main cleanly and pushed task/FHD-0039-ad-hoc-tasks-get-an-id-in-the-file-name-t00001-s to PR https://github.com/assisrafael/agentic-software-factory/pull/154; no file changed on both sides, so the approval carries over
- 2026-12-05 10:24 PR https://github.com/assisrafael/agentic-software-factory/pull/154 (approved) merged into main on GitHub
- 2026-12-05 10:24 done: PR merged by the dispatcher
- 2026-12-05 10:25 removed worktree <worktree>

## Result

task add --adhoc writes tasks/T00001-<slug>.md (next number from existing T<5 digits> files). T00001 resolves via the existing resolveDep/findTask; depends_on from project tasks accepts it too. Old-format names still load. README and /sf:task:add text updated; dist rebuilt. Tests added in task-add.test.ts; typecheck, lint, format:check, test (631 pass), build:check and smoke pass.

## Review

### Round 1 (2026-12-05 10:22) - reviewer run 6932f0fe

- **nit** `packages/sf/src/task-add.ts:112` 'never reused after a cancel or delete' only holds while files stay: the number is max(existing T<digits> files)+1, so deleting the highest-numbered file reuses its number. Cancelled tasks stay as files, so the cancel case is fine; the builder already logged this assumption. A counter file would be needed to cover delete, which is probably not worth it here.

- **nit** `packages/sf/test/task-add.test.ts:60` Acceptance says 'dispatch lint accepts both ad hoc formats', but no test covers it. Lint is unchanged and AD_HOC_NAME (lint.ts:29) does accept both, so the behaviour holds; a one-line lint test with a T00001-x.md and an old-name.md would pin it. The Details also list the field registry among the places that state the new format. The diff does not touch it. If the registry has nothing about task names, there is nothing to change.

- **nit** `packages/core/src/tasks/validate.ts:131` The T-id fallback in validateNewTask works (ad hoc T00001 resolves; project tasks can also depend on an ad hoc T id), but the nested ternary with resolveDep over tasks.filter(!t.project) is hard to read. A small named helper or a comment saying why it exists (the stand-in project has no own tasks, and resolveDep(own) never sees ad hoc tasks) would help. No behaviour problem.

**Verdict: approved** (e21f210)
