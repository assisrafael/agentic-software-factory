---
description: Pause the software factory dispatcher: running agents finish, no new ones start.
---

# Pause the dispatcher

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/view.mjs pause` (sets `dispatcher.paused: true` in `config.yml`; the dispatcher reads it every cycle).
2. Reply in one line with the `message` it printed. Undo with `/sf:dispatcher:resume`.
