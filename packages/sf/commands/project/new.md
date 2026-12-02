---
description: ‹name› ‹ID› [priority] [description] — Create an empty, active software factory project (no plan, no interview) to add tasks to by hand.
argument-hint: <name> <ID> [priority] [description]
---

# New project

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input (`$ARGUMENTS`): a kebab-case name, a 2 to 6 capital-letter id, an optional priority (`low`, `medium`, `high`, `critical`; default `medium`), and an optional description: everything after those, in free text. A third word that is not a priority starts the description. For a project that needs a plan, use `/sf:project:plan` instead. If anything is missing, ask for it.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project new <name> <ID> [priority]`. If it refuses (bad name or id, id already used), report the reason and stop.
2. If a description was given, replace the placeholder line under `## Goal` in the new `project.md` (`What should be true when this project is done.`) with it, as one short paragraph; change nothing else in the file.
3. Reply in two lines: the project's path, and that tasks go in its `tasks/` folder as `<ID>-NNNN-<slug>.md`, added with `/sf:task:add`. The project is `active`, so tasks start as soon as the dispatcher sees them.
