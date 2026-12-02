---
description: Restart the software factory task dispatcher so it loads new engine code; running agents keep going.
---

# Restart the task dispatcher

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`. If it says the dispatcher is not running, skip to step 3.
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs stop`, then check `status` every 2 seconds, for up to 30 seconds, until it says the dispatcher is not running. If it is still running after that, report it and stop; do not start a second one. Running builders and reviewers keep going through a restart and are picked up again.
3. Start it as `/sf:dispatcher:start` does: run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs dry-run`, then start it detached:
   `mkdir -p .dispatcher && setsid nohup node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs run >> .dispatcher/dispatcher.log 2>&1 &`
4. Run `status` once more and reply in two lines: the new pid (or why it did not start), and that it now runs the code on disk. Do not wait for it, poll it, or watch it afterwards.
