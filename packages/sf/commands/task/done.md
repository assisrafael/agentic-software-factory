---
description: ‹task name› — Close one software factory human task by name, once the person has done the step.
argument-hint: <task name>
---

# Close a human task

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a task name (the file name without `.md`, e.g. `SF-0050-enable-pages`), given as `$ARGUMENTS`. Only run this when the user typed the command or explicitly asked to close that task.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs task done <task>`. It only works for a human task (`assignee: human`) that is not yet finished.
2. Reply in one line with what it printed. If the task has a `check:` command, add that the dispatcher may also close it by itself once the check passes.
