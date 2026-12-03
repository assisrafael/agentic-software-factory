---
status: todo
repo: .
depends_on: [KGR-0002]
touches: [packages/core/src/graph/, packages/sf/src/dispatch.ts, packages/sf/src/pass.ts, packages/sf/src/view.ts, docs/KNOWLEDGE-GRAPH.md, packages/core/test/, packages/sf/test/]
---

# A generated graph of projects, tasks, repos, PRs and files

## Goal
Knowledge-graph gaps 1 to 3 and 5: one queryable, read-only view of the links the factory already has.

## Details
Implement the direction of `docs/KNOWLEDGE-GRAPH.md`:

- Core `buildGraph(ctx)` returns `{ nodes: [{ id, type, ... }], edges: [{ from, to, type }], computedAt }` with the node and edge types listed in that document, including the computed edges (`held_by`, `waiting_on` from `taskPhase`, `blocked_by`) and a `dangling: true` flag on an edge whose target does not exist.
- `dispatch graph [--json | --dot]`; the pass writes `.dispatcher/graph.json` atomically; `view` serves it to the sidebar.
- Markdown, git and GitHub stay the sources of truth; nothing reads the graph to decide anything.

## Acceptance criteria
- Tests on a fixture factory: the nodes and edges of a small project, the computed edges, a dangling dependency.
- `--dot` output renders with Graphviz (a test checks its shape).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
