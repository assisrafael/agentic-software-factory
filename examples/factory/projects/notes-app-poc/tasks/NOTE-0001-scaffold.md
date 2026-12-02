---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: []
---

# Scaffold the Vite + Svelte + TypeScript project

## Goal
The repo has a working Vite + Svelte + TypeScript project with a placeholder page.

## Details
The repo currently only has an initial commit (README.md, .gitignore). Create the project at the repo root (package.json, vite.config.ts, tsconfig, svelte config, index.html, src/main.ts, src/App.svelte). Add npm scripts `dev`, `build`, `preview` and `typecheck` (svelte-check + tsc). Keep the existing README.md for now (a later task rewrites it) and make sure .gitignore covers node_modules and dist. No backend. Do not install dependencies other than the toolchain.

## Acceptance criteria
- `npm install && npm run build` succeeds.
- `npm run typecheck` passes.
- `npm run dev` serves a placeholder page that renders an app title.
