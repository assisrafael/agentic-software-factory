## Review

### Round 1 (2026-12-03 00:34) - approved

- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (145 pass) and `build:check` all pass; `git status` clean afterwards.
- Acceptance criteria met: `init` creates config.yml, projects/, tasks/, RULES.md, .factory-version (`1`), `.repos/` and the gitignore lines; second run prints "nothing to do"; `dry-run` in the new folder is tested; templates ship in `packages/sf/`; `dist/` committed and current.
- nit: `packages/sf/src/init.ts` (gitignore handling): a `.gitignore` with CRLF endings gets `\n` lines appended, which is harmless but mixed. Not blocking.
- nit: `packages/sf/src/init.ts` `rel()` prints paths relative to cwd, so output can show `../..` paths when run with a folder elsewhere. Cosmetic.
