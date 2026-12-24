---
description: ‹idea id› [reason] — Drop a software factory idea (it will not be pursued) with a one-line reason.
argument-hint: <idea id> [reason]
---

# Drop an idea

Run from the factory folder (the one with `config.yml` and `ideas/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input (`$ARGUMENTS`): an idea id (e.g. `I00001`), then a one-line reason. If no id is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea list` and ask which. **A reason is required:** if none is given, ask the user for a one-line reason and do not continue without it.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea drop <id> <reason>`. It sets the status to `dropped` and records the reason on a `Status reason:` line under the Summary.
2. Reply in one line: the idea, its new status and the reason.
