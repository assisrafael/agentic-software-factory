---
description: ‹idea id› — Reopen a parked or dropped software factory idea.
argument-hint: <idea id>
---

# Reopen an idea

Run from the factory folder (the one with `config.yml` and `ideas/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: an idea id (e.g. `I00001`), given as `$ARGUMENTS`. If none is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea list --status parked` and `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea list --status dropped` and ask which.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea reopen <id>`. It sets the status back to `open` and removes the `Status reason:` line. It refuses an idea that is not parked or dropped.
2. Reply in one line: the idea and that it is open again.
