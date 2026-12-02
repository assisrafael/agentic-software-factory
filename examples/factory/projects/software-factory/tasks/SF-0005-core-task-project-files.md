---
status: todo
repo: /root/workspace
depends_on: [SF-0004]
touches: [packages/core/src/, packages/sf/src/lib.mjs]
---

# Core: task and project file access

## Goal
Reading and writing task and project files lives in `@software-factory/core`.

## Details
Move the frontmatter parser and writer, `listProjects`, `listTasks`, `readTask`, `setFields`, `appendLog`, `depRefs`, `resolveDep`, `findTask`, `priorityOf`, `runnable`, `fmtValue`, `PRIORITIES` and `PROJECT_STATUSES` from `lib.mjs` into typed modules in core, with `Task` and `Project` interfaces. The factory folder is passed in (a small context object), not read from a global. Behavior and file format are unchanged (README, "Task file format"); `lib.mjs` imports from core. Unit tests with temp folders: frontmatter round trip, field update preserving unknown fields and comments, log append, dependency resolution by full name and by id alone, projects with and without tasks.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- `node packages/sf/dist/dispatch.mjs status` lists the sample factory's tasks as before.
