## Review

### Round 1 (2026-12-03 02:47) - approved

- Acceptance criteria met. `pnpm run install-test` exits 0 (17 checks ok, including `claude plugin validate`). The script copies only `packages/sf/` (per `.claude-plugin/marketplace.json`) without `node_modules`, then runs `init`, `dry-run` and `view.mjs json` from an empty workspace with plain Node, and checks that the sample factory and other packages are absent. CI runs it as an extra step (`.github/workflows/ci.yml`).
- Negative check: in a scratch copy of the repo with `import '@software-factory/core'`, `'../../core/x.mjs'` and `import('lodash')` appended to `dist/view.mjs`, the script exits 1 with `FAIL dist imports nothing outside the plugin folder (view.mjs: @software-factory/core, view.mjs: ../../core/x.mjs, view.mjs: lodash)`.
- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (219 pass, 0 fail), `build:check` and `smoke` all pass. No stray files left in the worktree.
- Scope: only the script, the `package.json` script, the CI step and one line in `packages/sf/CLAUDE.md`; all within the task's `touches`.
- nit: `packages/sf/test/install-test.mjs:3` says "Run with `pnpm install-test`", which is pnpm's built-in command; the `pnpm run install-test` form (used in CI and CLAUDE.md) is the working one. The task text says `pnpm install-test`, and the builder logged the assumption, so this is only a comment fix.
- nit: `packages/sf/test/install-test.mjs:51` the import scan is a regex over bundled text, so a specifier inside a string or comment (e.g. `from "x"`) would be a false positive; none today, and a false positive fails loudly.
