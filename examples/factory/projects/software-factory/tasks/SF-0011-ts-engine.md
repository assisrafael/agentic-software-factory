---
status: todo
repo: /root/workspace
depends_on: [SF-0008, SF-0009, SF-0010, SF-0035, SF-0041]
touches: [packages/sf/src/projects.mjs, packages/sf/src/merge.mjs, packages/sf/src/pass.mjs, packages/sf/src/dispatch.mjs]
---

# Convert projects, merge, pass and dispatch to TypeScript

## Goal
The scheduling core and CLI are TypeScript; no `.mjs` is left under `packages/sf/src/` except `view`/`watch`.

## Details
Convert `projects`, `merge`, `pass` and `dispatch`. Keep CLI commands and output text. Unit-test project lifecycle transitions (approve refused with open questions, done/cancel refused with unfinished tasks, pause/resume) on a temp factory folder.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- `node packages/sf/dist/dispatch.mjs dry-run` and `project list` match their previous output on the sample factory.
