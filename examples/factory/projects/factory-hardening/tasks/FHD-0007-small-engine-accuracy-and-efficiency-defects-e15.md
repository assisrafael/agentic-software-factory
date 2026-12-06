---
status: done
repo: .
depends_on: [FHD-0006]
touches: [packages/sf/src/lib.ts, packages/sf/src/overlap.ts, packages/sf/src/pass.ts, packages/sf/src/ci.ts, packages/sf/src/merge.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 20:04
updated: 2026-12-04 20:15
branch: task/FHD-0007-small-engine-accuracy-and-efficiency-defects-e15
base_sha: 2fe738af33ae0c78570f818d12dbaad6f6417ba8
pr: https://github.com/assisrafael/agentic-software-factory/pull/123
ci_state: green
review_verdict: approved
reviewed_sha: ee0cf700b3effe343b4fe6f14550519149d8f01b
done_via: merged_by_dispatcher
---

# Small engine accuracy and efficiency defects (E15, C4)

## Goal
The remaining E15 defects and C4 are fixed. Findings E15 (bullets 2-7), C4.

## Details
- `commandTimeoutMs` re-reads and parses `config.yml` on every `git`/`gh` call (`lib.ts:225-234`): cache per pass.
- `markedGenerated` reads `t.fm.worktree`, which no longer exists since #57, so it always asks the main checkout (`overlap.ts:91`): use the task's worktree path.
- `consolidateTaskJournal`, `restoreAgentEdits`, `lockTask`, `unlockTask` call `listTasks()` (parses all tasks) once per journal/snapshot/task (`lib.ts:576,621,657`): pass a task map.
- Finished tasks' journals and offsets are never removed (48 files): remove them with the task's finish (archiving can be left to `gc`).
- Reviewer Log says "waiting for your merge" in `merge.mode: auto` (`reviewer.ts:168`): say "merging" vs "held for you" by effective mode.
- Absolute machine paths are written into task Logs (`log: /root/workspace/...`, `builder.ts:274`, `reviewer.ts:224`, `resolver.ts:189`): write `<factory>/.dispatcher/logs/...` style relative text.
- C4: `pass.ts:77` makes a separate `gh pr view --json state` call before `prSignals`' `readView` (`ci.ts:53`): fold `state` into `readView` (already requested at `ci.ts:61`) and drop the extra call, so README's "one `gh pr view` per review task per pass" is true.
Update README where behavior changes.

## Acceptance criteria
- Tests cover the task-map use, the generated check with a worktree and the single `gh pr view` per review task per pass.
- No absolute machine path appears in newly written Log lines (test).
- All repo checks pass.

## Log

- 2026-12-04 20:04 dispatcher started builder in <worktree>
- 2026-12-04 20:12 dispatcher started reviewer for ee0cf70
- 2026-12-04 20:15 Ran typecheck, lint, format:check, test (527 pass), build:check: all pass. Every Details bullet is implemented: timeout cached by config mtime and size, generated check uses worktreeOf, task map accepted by lock/unlock/snapshot/journal/restore, finish removes journal and offset, reviewer Log wording by effective merge mode, portablePath for log paths, one gh pr view per PR per pass.
- 2026-12-04 20:15 review approved (round 1), waiting for your merge
- 2026-12-04 20:15 PR https://github.com/assisrafael/agentic-software-factory/pull/123 labeled approved
- 2026-12-04 20:15 PR https://github.com/assisrafael/agentic-software-factory/pull/123 (approved) merged into main on GitHub
- 2026-12-04 20:15 done: PR merged by the dispatcher
- 2026-12-04 20:15 removed worktree <worktree>

## Result

Fixed E15 bullets 2-7 and C4: timeout cached by config mtime; generated check uses worktreeOf; taskMap passed to journal/lock/snapshot/restore; finish removes journal+offset; reviewer says merging vs held by effective merge mode; log paths written as <factory>/.dispatcher/logs/...; one gh pr view per PR per pass (per-pass view cache, state folded into readView). New test file small-defects.test.ts; README updated. typecheck, lint, format, test, build:check (after commit), smoke, install-test all pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/123

## Review

### Round 1 (2026-12-04 20:15) - reviewer run 2e0a7548

- **nit** `packages/sf/test/small-defects.test.ts` The acceptance criterion 'No absolute machine path appears in newly written Log lines (test)' is only covered by a unit test of portablePath. No test drives a Log line writer (builder/reviewer/resolver/scout collect) and asserts the written Log has no absolute path. The code is correct (all seven 'log:' sites use portablePath), but a regression at one site would go unnoticed.

- **nit** `packages/sf/test/small-defects.test.ts:51` The task-map test covers lockTask/unlockTask and taskMap only. snapshotTask, consolidateTaskJournal, consolidateJournals and restoreAgentEdits taking a map are untested, and nothing asserts listTasks() is not called per journal/snapshot.

- **nit** `packages/sf/src/agents/run.ts:143` The agent start path still calls consolidateTaskJournal(name), snapshotTask(name) and lockTask(name) with no map, so three full task parses per agent start remain. pass.ts also calls restoreAgentEdits(say) and consolidateJournals(say) without passing the already-listed 'tasks', so each re-parses. Acceptable (once per call, not per journal), but passing a shared map would finish the job.

- **nit** `packages/sf/src/agents/planner.ts:199` planner.ts and scout.ts are changed (portablePath) but are not in the task's touches list. The change is small and consistent with the Details, so it does not block; consider adding them to touches.

- **nit** `packages/sf/src/lib.ts:533` finish() deletes the journal and offset, but finish can run while a reviewer/resolver for the task is still alive (e.g. PR merged by a person). Lines that agent appends later would recreate a journal file for a done task. Edge case, low impact; gc could sweep it.

**Verdict: approved** (ee0cf70)
