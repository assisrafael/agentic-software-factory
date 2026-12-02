---
status: todo
repo: /root/workspace
depends_on: [SF-0012]
touches: [packages/sf/src/view.mjs, packages/sf/src/view.ts, packages/sf/types/index.d.ts]
---

# Let the view read one task or project for the sidebar overlay

## Goal
`view.mjs task <name>` and `view.mjs project <id or name>` print one task file or one `project.md` as JSON, so the sidebar can show it in a details overlay without reading files itself.

## Details
The sidebar (a mod) gets all its data from `view.mjs`. For the task overlay (SF-0047) add two read-only actions, in the same module the terminal dashboard shares:
- `node view.mjs task <name>` prints `{ "kind": "task", "name", "title", "project", "frontmatter": { ... }, "body": "<markdown after the frontmatter>", "updated": <mtime ms> }`. `<name>` is a task file name without `.md`, or a unique id prefix such as `SF-0042`.
- `node view.mjs project <id or name>` prints the same shape with `"kind": "project"` for the project's `project.md` (its `id` as `project`).
- Frontmatter values come back as strings, with control characters stripped as the rest of the view does; a body larger than 200 KB is cut with a trailing note. A name that is not a plain task or project name (path separators, `..`, empty) is refused; the actions only read files that `listTasks` and `listProjects` already know.
- An unknown or ambiguous name prints `{ "error": "<message>" }` and exits 0, so the pane can show it. Update the view's types in `types/index.d.ts` with the new result type.

## Acceptance criteria
- Tests (`node:test`) with a fixture factory cover: a task by full name and by id prefix, a project by id and by name, an unknown name, an ambiguous prefix, a path-traversal attempt, a large body, and control characters in a value.
- Nothing is written, and the existing actions (`json`, `pause`, `resume`, `start`, `stop`) behave as before.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.
