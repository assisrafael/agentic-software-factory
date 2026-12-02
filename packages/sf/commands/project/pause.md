---
description: ‹project id› — Pause a software factory project by id.
argument-hint: <project id>
---

# Pause a project

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a project id (e.g. `SF`), given as `$ARGUMENTS`. If none is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project list` and ask which.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project pause <id>`.
2. Reply in one line: the result (its tasks stop starting; running agents finish).
