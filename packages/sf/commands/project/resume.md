---
description: ‹project id› — Resume a software factory project by id.
argument-hint: <project id>
---

# Resume a project

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a project id (e.g. `SF`), given as `$ARGUMENTS`. If none is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project list` and ask which.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project resume <id>`.
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`. Reply in one line: the result (its tasks start again). If it says `dispatcher not running`, say so and that nothing starts until `/sf:dispatcher:start`.
