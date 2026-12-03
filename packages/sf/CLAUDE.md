# Working in `packages/sf` (the `sf` plugin)

- **Sources are TypeScript** in `src/` (run as ESM, imports end in `.ts`). `dist/*.mjs` is what runs and **is committed**: after changing `src/`, `hooks/` or `build.mjs`, run `pnpm build` from the repo root and commit `dist/`. `pnpm build:check` fails when `dist/` is stale.
- **Checks before a PR** (from the repo root): `pnpm typecheck`, `pnpm lint`, `pnpm format:check` (`pnpm format` fixes), `pnpm test`, `pnpm build:check`, `pnpm smoke` (after `pnpm build`: runs the built engine against a copy of the sample factory with a fake agent set through `workers.claude_command`; no real `claude`, no network).
  Also `pnpm run install-test` (not bare `pnpm install-test`, which is pnpm's own command): copies only `packages/sf/` into a temp plugin folder, then runs `init`, `dry-run` and `view.mjs json` from an empty workspace with plain Node and no `node_modules`, and fails if `dist/` imports anything outside the copy.
- **Tests** use `node:test` in `test/` (and `src/**/*.test.ts`). A test that needs a factory folder sets `process.env.FACTORY_CONTROL` to a temp dir *before* a dynamic `import()` of the module under test, since the locations are resolved at import.
- **The plugin folder is read-only at runtime** (it may be a plugin cache): agents and the engine never write there. Writable state belongs in the factory folder (`.dispatcher/`, tasks, `config.yml`).
- **Rules** live in `README.md` (how the factory works) and this file. A factory folder may add a `RULES.md` that extends them but cannot override them; agent prompts (`src/agents/rules.ts`) point at all of them.
- Keep the README in sync with behavior changes; engine code changes need a dispatcher restart to take effect.
