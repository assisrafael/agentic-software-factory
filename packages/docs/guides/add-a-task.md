# Add a task

Add one task to a project, or outside any project, without planning a whole new body of work. For a larger piece of work use `/sf:project:plan` instead.

Run the commands from the factory folder (the one with `config.yml`), or set `$FACTORY_CONTROL`. The full list is on the [Commands](/commands) page.

## Add an agent task

An agent task is a code, research or writing task that a builder agent does.

1. Run `/sf:task:add` with a short description, for example `/sf:task:add document the retry command`.
2. Answer the short interview. It only asks what is still unclear: the project (or ad hoc), the scope and acceptance criteria, the repository, dependencies, and whether a person has to do something first.
3. Read the finished task that is shown in chat and confirm it, or ask for changes. Nothing is written before you confirm.
4. The command writes the task as `todo` and tells you its path and when it will start. If the dispatcher is not running, nothing starts until `/sf:dispatcher:start`.

A task in an `active` project starts as soon as its dependencies are `done`. A task in a paused or draft project waits for the project. A task outside any project is called an ad hoc task: it takes a `priority` (`low`, `medium`, `high` or `critical`) instead of its project's.

The task file has a Goal, Details and Acceptance criteria. The format, the section rules and the statuses are in the [Rules reference](/concepts/rules), not repeated here.

## Add a human task

A human task is a step only a person can do: granting a token permission, enabling Pages, setting a secret or DNS record. It is written like any other task, but it has `assignee: human`. Its Details are the steps for the person. The dispatcher never starts an agent for it.

You do not need a separate command. When the interview asks whether a person has to do something first, say yes: `/sf:task:add` offers a human task for that step, shows it with the main task, and makes the main task depend on it. The main task then waits until the human task is `done`.

A human task can carry an optional `check:` field, a command that exits 0 once the step is done. See [Complete it by a check](#complete-it-by-a-check).

## Complete a human task

An open human task whose dependencies are done is waiting for you. It is listed under NEEDS YOU in the sidebar and the dashboard, with the command to close it.

1. Do the steps in the task's Details.
2. Close it with `/sf:task:done` and the task name, for example `/sf:task:done SF-0050-enable-pages`. It works only for a human task that is not yet finished. In the sidebar, the DONE button does the same after a confirmation.

The tasks that depend on it then become eligible to start.

## Complete it by a check

If the task has a `check:`, the dispatcher runs it on its own and closes the task when it exits 0, so you may not have to run `/sf:task:done` at all. The check runs unattended with a restricted command list and a minimal environment, so read each `check:` before you resume a project. The rules for what a check may contain and when it runs are in the [Rules reference](/concepts/rules) under Human tasks.
