---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold]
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
## Result
## Review
