---
description: ‹task name› — Cancel one software factory task by name.
argument-hint: <task name>
---

# Cancel a task

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a task name (the file name without `.md`, e.g. `SF-0003-engine-uses-core`), given as `$ARGUMENTS`. Only run this when the user typed the command or explicitly asked to cancel that task.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs cancel <task>`. A running agent for the task is stopped by the dispatcher.
2. Reply in one line with what it printed.
