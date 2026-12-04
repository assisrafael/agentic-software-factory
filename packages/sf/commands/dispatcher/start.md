---
description: Start the software factory task dispatcher in the background and return immediately.
---

# Start the task dispatcher

The dispatcher is the script `${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs` (the plugin's engine). Tasks, settings and runtime state live in the factory folder: the current directory (it has `config.yml` and `projects/`), else `$FACTORY_CONTROL`. Run every command from the factory folder. It does all the scheduling itself; you only launch it. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`. If it says the dispatcher is running, tell the user and stop.
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs dry-run` and keep its output.
3. Start the dispatcher detached, so it survives this session and does not use it:
   `mkdir -p .dispatcher && setsid nohup node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs run >> .dispatcher/dispatcher.log 2>&1 &`
4. Reply in two or three lines: that it started, which tasks the dry run says it will start first, and where to look (`node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`, `.dispatcher/dispatcher.log`, `task show <task>` / `task logs <task>` for a task's last run (raw: `.dispatcher/logs/<task>.out.json`)), and mention `node ${CLAUDE_PLUGIN_ROOT}/dist/watch.mjs` for a live view in a terminal split. Do not wait for it, poll it, or watch it.

To stop it: `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs stop`.
