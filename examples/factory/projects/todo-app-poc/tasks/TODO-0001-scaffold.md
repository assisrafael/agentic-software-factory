---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: []
---

# Scaffold the Hono + TypeScript project

## Goal
A runnable TypeScript project with Hono serving a placeholder page, ready for the other tasks to build on.

## Details
- Node + npm. Create `package.json` (`"type": "module"`), `tsconfig.json` with JSX enabled for Hono (`"jsx": "react-jsx"`, `"jsxImportSource": "hono/jsx"`), strict mode.
- Dependencies: `hono`, `@hono/node-server`; dev: `typescript`, `tsx`, `@types/node`.
- Structure: `src/app.ts` exports `createApp(deps?)` returning a Hono app (so tests can build it without starting a server); `src/index.ts` starts the server on `PORT` (default 3000).
- Scripts: `dev` (tsx watch), `start`, `build` (tsc), `typecheck`.
- `GET /` returns a simple placeholder HTML page.
- Commit `package-lock.json`.

## Acceptance criteria
- `npm install && npm run typecheck` passes.
- `npm run dev` serves the placeholder at http://localhost:3000/.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
