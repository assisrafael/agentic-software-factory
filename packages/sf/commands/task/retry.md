---
description: ‹task name› [--reset-rounds] — Put a blocked software factory task back to todo.
argument-hint: <task name> [--reset-rounds] | --all --reason <blocked_reason>
---

# Retry a blocked task

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: `$ARGUMENTS`: a task name (the file name without `.md`), optionally `--reset-rounds` (zero the rework, CI, conflict, merge and retry counters), or `--all --reason <blocked_reason>` to retry every blocked task with that reason. Only run this when the user typed the command or explicitly asked to retry.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs task retry $ARGUMENTS`. It refuses while an agent of the task is live and for human or finished tasks.
2. Reply in one line with what it printed.
