---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0001]
touches: [package.json, package-lock.json]
---

# Set up lint and format

## Goal
ESLint and Prettier are configured for TypeScript and Svelte, as in the todo-app PoC.

## Details
Look at /root/workspace/.repos/todo-app for how it exposes lint and format scripts and mirror the conventions where they apply. Add scripts `lint`, `format` and `format:check`. Fix any findings in the scaffold so lint is clean. Add ignores for dist and node_modules.

## Acceptance criteria
- `npm run lint` and `npm run format:check` pass on a clean checkout.
- `npm run typecheck` still passes.
