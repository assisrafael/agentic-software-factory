---
status: done
repo: .
depends_on: [RVW-0002]
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/src/human.ts, packages/sf/README.md, packages/sf/test/]
started: 2026-12-03 22:24
updated: 2026-12-03 22:34
pr: https://github.com/assisrafael/agentic-software-factory/pull/91
branch: task/RVW-0016-sidebar-done-button-human-tasks
base_sha: e2798b03fa57f6f40f2585ea145843aa3faf3166
ci_state: green
review_verdict: approved
reviewed_sha: 075d13a6e377c83b0b62a5f41242a3a42b832c07
---

# DONE button for human tasks in the sidebar

## Goal
A person closes a human task with one click in the sidebar's task preview, instead of typing `/sf:task:done <task>`.

## Details
The sidebar already runs engine actions from buttons (`act()` in `packages/sf/hooks/register.tsx`, with an optional `confirm` text; Pause/Resume are the model) and the item preview has its own buttons. Add a DONE button that calls the same logic as `dispatch task done`.

- **Where:** the task preview (`openItem` for a task), shown only when the task is a human task, is still open, and its dependencies are `done` (the same condition that lists it under NEEDS YOU). Optionally a small button on the NEEDS YOU row.
- **Logic in `view.ts`:** a new action `done <task>` that calls the existing `task done` function (so it refuses a non-human or finished task with the same message) and returns a message. The hook only wires the button and shows the answer; no rule lives in the `.tsx` file.
- **Confirm:** ask "Mark <task> as done?" first (`confirm` of `act()`), since this unblocks the dependents and, for a task with `check:`, skips the check.
- **Failing check:** when the task has a `check:` whose last result failed, show its output line next to the button.
- **Writes:** the action writes the task file through the write module of RVW-0002.
- **Docs:** one line in `packages/sf/README.md` ("Human tasks", attention list).
- **Out of scope:** a Cancel button or any other task action.

## Acceptance criteria
- Tests on `view.ts`: `done` on an open human task with its dependencies done sets `done` and logs "done by the human"; it refuses an agent task, a finished task and a human task whose dependencies are not done, with a message and no change to the file.
- The button appears only in the cases above (a test of the visibility rule, or of the view data that drives it), and a failing check's output is shown with it.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 22:24 dispatcher started builder in <worktree>
- 2026-12-03 23:10 builder: PR #91 opened; confirm is a second press on the preview button; no NEEDS YOU row button; `done` also refuses a human task whose dependencies are not done
- 2026-12-03 22:32 dispatcher started reviewer for 075d13a
- 2026-12-03 22:34 Ran lint, format:check, typecheck, test (353 pass), smoke, build:check, install-test: all pass, git status clean; dist/ committed and current. Acceptance criteria met: view action done + tests (success, agent, finished, deps not done with file unchanged), canDone/checkFailing view data tested, README line added, scope limited to the touched files.
- 2026-12-03 22:34 review approved (round 1), waiting for your merge
- 2026-12-03 22:34 PR https://github.com/assisrafael/agentic-software-factory/pull/91 labeled approved
- 2026-12-03 22:34 PR https://github.com/assisrafael/agentic-software-factory/pull/91 (approved) merged into main on GitHub
- 2026-12-03 22:34 done: PR merged by the dispatcher
- 2026-12-03 22:34 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 22:34) - reviewer run f9630f14

- **nit** `packages/sf/hooks/register.tsx:340` Confirmation is a second press on the same button, not act()'s 'confirm' parameter as the task suggested. It works and the builder logged it. But act() writes the answer to the sidebar notice, not the preview overlay, so a refusal (e.g. the task changed meanwhile) is not visible next to the button. The overlay reloads and the button disappears, so this is a minor UX gap.

- **nit** `packages/sf/src/view.ts:516` markDone refuses a human task that is neither done nor cancelled and not canMarkDone with 'its dependencies are not done'. For a human task with status blocked/doing and all dependencies done the message is misleading. Consider 'not your turn yet' without naming the cause. Also the NEEDS YOU condition is duplicated in canMarkDone and buildView (equivalent today); a shared helper would avoid drift.

**Verdict: approved** (075d13a)
