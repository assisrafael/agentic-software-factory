---
description: ‹project id› — Approve a draft software factory project so the planner writes its tasks.
argument-hint: <project id>
---

# Approve a project

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a project id, given as `$ARGUMENTS`. Only run this when the user typed the command or explicitly asked to approve that project; never approve on your own.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project approve <id>`. If it refuses (open questions, no real Goal, wrong status), report the reason and stop.
2. Reply in two lines: that the planner will write the tasks on the dispatcher's next cycle (the dispatcher must be running; `/sf:dispatcher:start`), and that the project ends paused for review, then `/sf:project:resume <id>`.
