---
status: todo
repo: /root/workspace
depends_on: [SF-0030]
touches: [packages/docs/]
---

# Docs content: getting started, concepts, commands, config reference

## Goal
The site tells a new user how to install, set up a factory and run a project, and documents every command and setting.

## Details
Getting started: install from the marketplace, `/sf:factory:init`, clone a repo into `.repos/`, `/sf:project:plan`, approve, `/sf:dispatcher:start`. Concepts: factory folder, projects, tasks and statuses, agents, merge modes, self-healing. Commands: one entry per `/sf:<scope>:<action>`, generated from the `commands/*.md` descriptions. Config reference: every key of `config.example.yml`, generated from it. Keep it short: no tutorials or videos.

## Acceptance criteria
- Every command in `packages/sf/commands/` and every key of `config.example.yml` appears on the site (a script or test checks it).
- `pnpm --filter docs build` passes.
