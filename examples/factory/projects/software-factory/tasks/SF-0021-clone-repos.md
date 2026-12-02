---
status: todo
repo: /root/workspace
depends_on: [SF-0015, SF-0020]
touches: [packages/sf/src/agents/planner.ts, packages/sf/src/init.ts, packages/core/src/, packages/sf/commands/project/plan.md]
---

# Clone missing repos into .repos/ (planner and init)

## Goal
The planner and the init command clone repos that are missing from `.repos/`; the dispatcher never does.

## Details
Add a `cloneRepo(ref, workspace)` helper (git clone of a GitHub URL into `.repos/<name>`, skipped when it exists) and a `repo clone <url|name>` engine subcommand. The planner runs it for every `repos:` entry in the project that is a URL and not yet cloned before it plans; `/sf:project:plan` and init (`init --repo <url>`) offer it. Confirm with a test that nothing in the dispatcher pass path calls it. Tests use a local bare repo as the remote.

## Acceptance criteria
- Planning a project whose `repos:` has a URL clones it into `.repos/<name>` first; running again does nothing.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
