---
status: todo
repo: /root/workspace
depends_on: [SF-0018, SF-0019]
touches: [packages/sf/commands/factory/, packages/sf/src/init.ts, packages/sf/src/dispatch.ts, packages/sf/templates/]
---

# /sf:factory:init command and the scaffold it creates

## Goal
`/sf:factory:init` scaffolds a factory in the user's workspace.

## Details
Add an engine subcommand `init [folder]` (non-interactive, idempotent, never overwrites) and a command `commands/factory/init.md` that runs it and explains the next step (`/sf:dispatcher:start`). It creates `config.yml` from `config.example.yml`, `projects/`, `tasks/`, `RULES.md` (short template), a format version file (`.factory-version` or a key in `config.yml`; value `1`) and `<workspace>/.repos/` with the gitignore lines for `.repos/`, `.worktrees/`, `.dispatcher/`. The template files must ship inside `packages/sf/`. Tests on a temp workspace: first run creates, second changes nothing.

## Acceptance criteria
- `node packages/sf/dist/dispatch.mjs init <tmp>` creates the files; a second run reports nothing to do.
- `dispatch.mjs dry-run` works in the new folder.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
