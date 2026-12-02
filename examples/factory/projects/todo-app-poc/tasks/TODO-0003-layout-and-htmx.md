---
status: done
pr: https://github.com/assisrafael/todo-app/pull/3
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold]
touches: [src/app.ts, src/app.tsx, src/views/Layout.tsx, src/views/, public/styles.css, public/htmx.min.js, public/, package.json, package-lock.json, tsconfig.json, src/index.ts, test/, src/app.test.ts, README.md, .gitignore]
scouted: true
updated: 2026-12-02 00:47
started: 2026-12-02 00:39
branch: task/TODO-0003-layout-and-htmx
worktree: /root/workspace/.worktrees/TODO-0003-layout-and-htmx
base_sha: 971b0ee10d3d97d06263525235966fbc7c5e6b98
review_verdict: approved
reviewed_sha: c3987da0a9c43fbab12e4a815ac3fb657cde9880
---

# Base layout, static assets and htmx

## Goal
A shared HTML layout that loads htmx and a stylesheet, plus static file serving.

## Details
- `src/views/Layout.tsx`: Hono JSX component rendering `<html>`, `<head>` (title, viewport, stylesheet, htmx script) and a `<main>` slot.
- Add `htmx.org` as an npm dependency and serve its minified build from `/static/htmx.min.js` (no CDN, the app must work offline). Serve the `public/` folder at `/static/*` with `serveStatic` from `@hono/node-server/serve-static`.
- Create an empty-ish `public/styles.css` (real styling is another task).
- `GET /` renders the layout with an `<h1>Todos</h1>` placeholder.

## Acceptance criteria
- `/static/htmx.min.js` and `/static/styles.css` return 200 with the right content types.
- `npm run typecheck` passes.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 00:28 dispatcher started a scout to guess which files this task touches
- 2026-12-02 00:29 scout guessed touches: src/app.ts, src/app.tsx, src/views/Layout.tsx, src/views/, public/styles.css, public/htmx.min.js, public/, package.json, package-lock.json, tsconfig.json, src/index.ts, test/, src/app.test.ts, README.md, .gitignore
- 2026-12-02 00:39 dispatcher started builder in /root/workspace/.worktrees/TODO-0003-layout-and-htmx

- 2026-12-02 00:50 builder: implemented Layout, static serving, htmx; renamed app.ts to app.tsx for JSX; added npm test; PR opened
- 2026-12-02 00:42 dispatcher started reviewer for c3987da
- 2026-12-02 00:47 review approved (round 1), waiting for your merge
- 2026-12-02 00:47 PR https://github.com/assisrafael/todo-app/pull/3 labeled approved and merged into main on GitHub
- 2026-12-02 00:47 done: PR merged by the dispatcher
- 2026-12-02 00:47 removed worktree /root/workspace/.worktrees/TODO-0003-layout-and-htmx

## Result
PR https://github.com/assisrafael/todo-app/pull/3; typecheck and tests pass.
## Review

### Round 1 (2026-12-02 00:42) - approved
Checks: `npm run typecheck` passes; `npm test` passes (2 tests, 0 fail). `public/htmx.min.js` is byte-identical to `node_modules/htmx.org/dist/htmx.min.js`. `git status` is clean.
Acceptance criteria met: `/static/htmx.min.js` returns 200 with a javascript content type, `/static/styles.css` returns 200 with text/css, and `GET /` renders `<h1>Todos</h1>` inside the Layout.
- nit: src/app.tsx:14 - `serveStatic({ root: './public' })` resolves against the process cwd, so the app serves no assets if it is started from another directory. Fine for `npm start`.
- nit: src/app.tsx - The `app.ts` to `app.tsx` rename is needed for JSX and is covered by `touches`. Imports use `./app.js`, which still resolves.
- nit: package.json - The `npm test` script is not in the task Details, but it is small and useful.
