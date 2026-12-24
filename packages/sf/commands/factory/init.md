---
description: ‹folder› — Scaffold a software factory (config, projects, tasks, rules) in the workspace; safe to run again.
---

# Initialize a factory

Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs init $ARGUMENTS` (the folder defaults to the current directory; add `--repo <github url>` once per repo to clone it into `.repos/` too, skipped when already there). It is non-interactive and idempotent: it creates `config.yml` (from `config.example.yml`), `projects/`, `tasks/`, `RULES.md`, `.factory-version`, `.repos/` and the `.gitignore` lines for `.repos/`, `.worktrees/` and `.dispatcher/`, and never overwrites anything that exists. Do not use the `asf` plugin and do not write memories.

Reply in two or three lines: what it created (or that there was nothing to do), then the next step: review `config.yml` and `RULES.md`, add a project (`/sf:project:plan <concept>` or `/sf:project:new`), and start the dispatcher from that folder with `/sf:dispatcher:start`.
