---
description: ‹project id› — Close a finished software factory project by id.
argument-hint: <project id>
---

# Close a project

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a project id (e.g. `NOTE`), given as `$ARGUMENTS`. If none is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project list` and offer the active projects whose tasks are all done.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project done <id>`. It refuses while a task is unfinished or the project is still planning; report the reason and stop (do not cancel tasks to get around it).
2. Reply in one line: `<name> done`.
