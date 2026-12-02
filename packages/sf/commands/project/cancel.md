---
description: ‹project id› — Cancel a software factory project by id (its tasks must be finished or cancelled first).
argument-hint: <project id>
---

# Cancel a project

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a project id, given as `$ARGUMENTS`. Only run this when the user typed the command or explicitly asked to cancel that project.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project cancel <id>`. If it refuses because tasks are unfinished, list them and tell the user to cancel each with `/sf:task:cancel <task>` first; do not cancel them yourself.
2. Reply in one line: `<name> cancelled`.
