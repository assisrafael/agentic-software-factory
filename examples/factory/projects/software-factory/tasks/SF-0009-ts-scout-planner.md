---
status: todo
repo: /root/workspace
depends_on: [SF-0007]
touches: [packages/sf/src/agents/scout.mjs, packages/sf/src/agents/planner.mjs, packages/sf/src/agents/scout.ts, packages/sf/src/agents/planner.ts]
---

# Convert the scout and planner agents to TypeScript

## Goal
`agents/scout` and `agents/planner` are TypeScript.

## Details
Convert both. Keep behavior; the planner prompt is unchanged. Unit-test the pure parts (parsing a scout's JSON answer, deciding whether a task needs a scout, building the planner's allowed directories).

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
