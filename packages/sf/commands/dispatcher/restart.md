---
description: Restart the software factory task dispatcher so it loads new engine code; running agents keep going.
---

# Restart the task dispatcher

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs restart` (add `--wait <seconds>` to change the 30 s it waits for the old dispatcher to leave). It stops the dispatcher, waits for the lock to free, starts a new one detached and confirms it by its heartbeat. Running builders and reviewers keep going through a restart and are picked up again.
2. Reply in two lines: its output (the new pid, or why it failed: a non-zero exit means no new dispatcher is confirmed; do not start a second one by hand) and that it now runs the code on disk. Do not poll or watch it afterwards.
