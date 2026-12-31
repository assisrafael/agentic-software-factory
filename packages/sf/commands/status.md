---
description: Show the software factory dispatcher state, projects and tasks.
---

# Factory status

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status --open` (add `--project <id>` to filter, `--json` for JSON, `--summary` for a deterministic summary that needs no rewriting) and `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project list`.
2. Reply with a short summary: whether the dispatcher runs and is paused, each project's status and counts, tasks in progress, in review or blocked, and anything that needs the user (a blocked task, a project waiting for `/sf:project:resume`). Do not list finished tasks.
