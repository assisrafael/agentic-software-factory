---
status: done
repo: .
depends_on: [SF-0018, SF-0019]
touches: [packages/sf/commands/factory/, packages/sf/src/init.ts, packages/sf/src/dispatch.ts, packages/sf/templates/]
started: 2026-12-03 00:32
updated: 2026-12-03 01:40
pr: https://github.com/assisrafael/agentic-software-factory/pull/39
branch: task/SF-0020-factory-init
base_sha: 6e95f846f702191187dba480884e052296e7ac79
review_verdict: approved
reviewed_sha: fe007e5bb6875d56f74c3d3dfafff58e3a158862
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

## Log

- 2026-12-03 00:32 dispatcher started builder in <worktree>
- 2026-12-03 00:48 assumption: workspace = $FACTORY_WORKSPACE, else nearest ancestor holding `.repos/`, else the factory folder itself; version kept in `.factory-version`
- 2026-12-03 00:50 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/39; typecheck, lint, format, test (145) and build pass
- 2026-12-03 00:34 dispatcher started reviewer for fe007e5
- 2026-12-03 00:34 review approved (round 1), waiting for your merge
- 2026-12-03 00:34 PR https://github.com/assisrafael/agentic-software-factory/pull/39 labeled approved
- 2026-12-03 01:40 done: PR merged
- 2026-12-03 01:40 removed worktree <worktree>

## Result
`dispatch.mjs init [folder]` and `/sf:factory:init` added; tests cover first run, second run (nothing to do), no overwrite, and `dry-run` in the new folder.

## Review

### Round 1 (2026-12-03 00:34) - approved
- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (145 pass) and `build:check` all pass; `git status` clean afterwards.
- Acceptance criteria met: `init` creates config.yml, projects/, tasks/, RULES.md, .factory-version (`1`), `.repos/` and the gitignore lines; second run prints "nothing to do"; `dry-run` in the new folder is tested; templates ship in `packages/sf/`; `dist/` committed and current.
- nit: `packages/sf/src/init.ts` (gitignore handling): a `.gitignore` with CRLF endings gets `\n` lines appended, which is harmless but mixed. Not blocking.
- nit: `packages/sf/src/init.ts` `rel()` prints paths relative to cwd, so output can show `../..` paths when run with a folder elsewhere. Cosmetic.
