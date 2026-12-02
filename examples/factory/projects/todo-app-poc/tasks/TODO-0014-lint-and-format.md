---
status: done
pr: https://github.com/assisrafael/todo-app/pull/7
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold]
touches: [package.json, package-lock.json, .prettierrc, .prettierignore, eslint.config.js, eslint.config.mjs, eslint.config.ts, src/app.ts, src/index.ts, README.md, tsconfig.json, .gitignore]
scouted: true
updated: 2026-12-02 01:16
started: 2026-12-02 01:08
branch: task/TODO-0014-lint-and-format
worktree: /root/workspace/.worktrees/TODO-0014-lint-and-format
base_sha: 1c3a2124dcd93bea62ddee324fbd4358bec1b31d
review_verdict: approved
reviewed_sha: afd83abf8a19d1c724974d6f97edafb21ff0d097
---

# ESLint and Prettier

## Goal
Consistent code style enforced by tooling.

## Details
- Add Prettier and ESLint (flat config, `typescript-eslint`) with sensible defaults and a `.prettierrc`.
- Scripts: `lint`, `format`, `format:check`.
- Run the formatter over the existing code and fix lint errors on the branch.

## Acceptance criteria
- `npm run lint` and `npm run format:check` pass.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 00:29 dispatcher started a scout to guess which files this task touches
- 2026-12-02 00:29 scout guessed touches: package.json, package-lock.json, .prettierrc, .prettierignore, eslint.config.js, eslint.config.mjs, eslint.config.ts, src/app.ts, src/index.ts, README.md, tsconfig.json, .gitignore
- 2026-12-02 01:08 dispatcher started builder in /root/workspace/.worktrees/TODO-0014-lint-and-format

- 2026-12-02 01:15 builder: added ESLint+Prettier, formatted code, opened PR #7. Assumption: typescript pinned to ~6.0.2 because typescript-eslint does not support TS 7.
- 2026-12-02 01:10 dispatcher started reviewer for 5ca2d1f
- 2026-12-02 01:15 review approved (round 1), waiting for your merge
- 2026-12-02 01:15 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 01:16 PR https://github.com/assisrafael/todo-app/pull/7 labeled approved and merged into main on GitHub
- 2026-12-02 01:16 done: PR merged by the dispatcher
- 2026-12-02 01:16 removed worktree /root/workspace/.worktrees/TODO-0014-lint-and-format

## Result
PR https://github.com/assisrafael/todo-app/pull/7; lint, format:check, typecheck, build, tests pass.
## Review

### Round 1 (2026-12-02 01:10) - approved
- Checks: `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm test` (15/15) all pass; worktree clean afterwards.
- Acceptance criteria met: flat config with typescript-eslint, `.prettierrc`, scripts `lint`/`format`/`format:check`, existing code formatted.
- nit: package.json:28 - TypeScript downgraded from ^7.0.2 to ~6.0.2 because typescript-eslint lacks TS 7 support. Justified and logged by the builder, but it is a notable side effect; consider noting it in the PR description.
- nit: README.md - the new scripts are not documented (README was listed in `touches`).
- nit: eslint.config.js:1 - `tseslint.config()` is deprecated in newer typescript-eslint; `defineConfig` from `eslint/config` is the current form. Works as is.
