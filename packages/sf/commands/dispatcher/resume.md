---
description: Resume a paused software factory dispatcher so new agents start again.
---

# Resume the dispatcher

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/view.mjs resume` (sets `dispatcher.paused: false`).
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`. If the dispatcher is not running, say so and suggest `/sf:dispatcher:start`.
3. Reply in one or two lines: what changed and whether the dispatcher is running. New agents start on its next cycle (`poll_interval_minutes` in `config.yml`).
