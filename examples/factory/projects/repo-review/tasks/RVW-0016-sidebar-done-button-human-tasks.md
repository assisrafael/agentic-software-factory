---
status: todo
repo: .
depends_on: [RVW-0002]
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/src/human.ts, packages/sf/README.md, packages/sf/test/]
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
