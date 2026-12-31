---
description: Stop the software factory task dispatcher; running agents keep going.
---

# Stop the dispatcher

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs stop`.
2. Reply in one line with what it printed. Running builders and reviewers finish on their own; to hold new work without stopping the dispatcher, use `/sf:dispatcher:pause`.
