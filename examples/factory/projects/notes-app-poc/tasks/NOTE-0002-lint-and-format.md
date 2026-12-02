---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0001]
touches: [package.json, package-lock.json]
started: 2026-12-02 01:20
updated: 2026-12-02 01:31
pr: https://github.com/assisrafael/notes-app/pull/2
branch: task/NOTE-0002-lint-and-format
worktree: /root/workspace/.worktrees/NOTE-0002-lint-and-format
base_sha: 2e1687d563fe587cf4c27104e28c3dbfe20dd5c7
review_verdict: approved
reviewed_sha: 84a17143e3fb7ceb4e3d43aaf0ee202d967d29b4
---

# Set up lint and format

## Goal
ESLint and Prettier are configured for TypeScript and Svelte, as in the todo-app PoC.

## Details
Look at /root/workspace/.repos/todo-app for how it exposes lint and format scripts and mirror the conventions where they apply. Add scripts `lint`, `format` and `format:check`. Fix any findings in the scaffold so lint is clean. Add ignores for dist and node_modules.

## Acceptance criteria
- `npm run lint` and `npm run format:check` pass on a clean checkout.
- `npm run typecheck` still passes.

## Log

- 2026-12-02 01:20 dispatcher started builder in /root/workspace/.worktrees/NOTE-0002-lint-and-format
- 2026-12-02 01:30 assumption: Prettier options and ignores copied from todo-app; added svelte plugins; browser+node globals enabled
- 2026-12-02 01:30 lint, format:check, typecheck all pass; PR opened: https://github.com/assisrafael/notes-app/pull/2
- 2026-12-02 01:25 dispatcher started reviewer for 84a1714

### Round 1 (2026-12-02 01:25) - approved

- Checks: `npm run lint` (no output, exit clean), `npm run format:check` ("All matched files use Prettier code style!") and `npm run typecheck` (0 errors, 0 warnings) all pass. No test script exists. `git status` is clean.
- Acceptance criteria met: scripts `lint`, `format`, `format:check` added and match todo-app; ESLint flat config covers TypeScript and Svelte; ignores for dist and node_modules present; scaffold reformatted to pass.
- nit: eslint.config.js:12 enables both browser and node globals for all files. This is fine for a scaffold, but could be narrowed (node only for vite/svelte configs) later.
- nit: .prettierignore and eslint.config.js ignore `public/`, which does not exist in this repo. It is harmless and mirrors todo-app.
- 2026-12-02 01:30 review approved (round 1), waiting for your merge
- 2026-12-02 01:31 PR https://github.com/assisrafael/notes-app/pull/2 labeled approved and merged into main on GitHub
- 2026-12-02 01:31 done: PR merged by the dispatcher
- 2026-12-02 01:31 removed worktree /root/workspace/.worktrees/NOTE-0002-lint-and-format
