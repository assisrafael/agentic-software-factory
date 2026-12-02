---
name: start-task-dispatcher
description: Start the software factory task dispatcher in the background and return immediately. Use when the user types /start-task-dispatcher.
---

# Start the task dispatcher

The dispatcher is the script `packages/sf/dispatcher/dispatch.mjs` in `/root/workspace` (the monorepo root, the folder that contains this `.claude/` directory). Tasks, settings and runtime state live in the sample factory, `examples/factory/`. It does all the scheduling itself; you only launch it. Do not use the `asf` plugin and do not write memories.

1. Run `node packages/sf/dispatcher/dispatch.mjs status`. If it says the dispatcher is running, tell the user and stop.
2. Run `node packages/sf/dispatcher/dispatch.mjs dry-run` and keep its output.
3. Start the dispatcher detached, so it survives this session and does not use it:
   `cd /root/workspace && mkdir -p examples/factory/.dispatcher && setsid nohup node packages/sf/dispatcher/dispatch.mjs run >> examples/factory/.dispatcher/dispatcher.log 2>&1 &`
4. Reply in two or three lines: that it started, which tasks the dry run says it will start first, and where to look (`node packages/sf/dispatcher/dispatch.mjs status`, `examples/factory/.dispatcher/dispatcher.log`, `examples/factory/.dispatcher/logs/<task>.log`), and mention `node packages/sf/dispatcher/watch.mjs` for a live view in a terminal split. Do not wait for it, poll it, or watch it.

To stop it: `node packages/sf/dispatcher/dispatch.mjs stop`.
