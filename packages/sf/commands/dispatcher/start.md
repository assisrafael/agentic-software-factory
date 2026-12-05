---
description: Start the software factory task dispatcher in the background and return immediately.
---

# Start the task dispatcher

The dispatcher is the script `${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs` (the plugin's engine). Tasks, settings and runtime state live in the factory folder: the current directory (it has `config.yml` and `projects/`), else `$FACTORY_CONTROL`. Run every command from the factory folder. It does all the scheduling itself; you only launch it. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs start`. It starts the dispatcher detached (it survives this session) and returns at once, printing the pid, or `already running` if one is. If it fails, report its output and stop.
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs dry-run` and keep its output.
3. Reply in two or three lines: that it started (or was already running), which tasks the dry run says it will start first, and where to look (`node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`, `.dispatcher/dispatcher.log`, `task show <task>` / `task logs <task>` for a task's last run (raw: `.dispatcher/logs/<task>.out.json` for the final result, `<task>.<run>.jsonl` for the transcript)), and mention `node ${CLAUDE_PLUGIN_ROOT}/dist/watch.mjs` for a live view in a terminal split. Do not wait for it, poll it, or watch it.

To stop it: `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs stop`.
