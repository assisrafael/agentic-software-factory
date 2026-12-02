---
status: todo
repo: /root/workspace
depends_on: [SF-0042]
touches: [packages/sf/commands/task/done.md, packages/sf/commands/task/add.md, packages/sf/README.md, README.md]
---

# Commands and docs for human tasks

## Goal
`/sf:task:done` closes a human task, `/sf:task:add` knows about human prerequisites, and the README documents human tasks.

## Details
- **`/sf:task:done ‹task name›`** (`commands/task/done.md`, like the other task commands, with the argument shown in the description): runs `node ${CLAUDE_PLUGIN_ROOT}/src/dispatch.mjs task done <task>` (the TypeScript build's path once it exists), reports in one line, and only runs when the user typed it or asked for it. If the task has a `check:`, say that the dispatcher may also close it by itself.
- **`/sf:task:add`:** the interview asks whether a human has to do something first (repo settings, secrets, token permissions, DNS, accounts, approvals); if so it offers to add a human task (`assignee: human`, a clear instruction list, an optional `check:` command) and makes the new task depend on it.
- **README:** a section on human tasks (format, scheduling, `check:`, the attention list, closing), the new command in the command tables of both READMEs, and the field in the task format.

## Acceptance criteria
- `commands/task/done.md` exists, validates (`claude plugin validate packages/sf`) and its description starts with the argument.
- The READMEs describe human tasks and list `/sf:task:done`; `/sf:task:add` mentions the prerequisite question.
- No change to other commands.
