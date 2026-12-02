---
status: todo
repo: /root/workspace
depends_on: [SF-0006]
touches: [packages/sf/src/agents/run.mjs, packages/sf/src/agents/run.ts]
---

# Convert agents/run.mjs to TypeScript

## Goal
The shared `claude -p` runner and failure classification are TypeScript and tested.

## Details
Convert `agents/run.mjs` to `run.ts`. Unit-test `classifyRun`, `retryable`, `backoffMs`, the usage-limit hold and circuit breaker logic (README "Self-healing") with fixture outputs; do not spawn a real `claude`.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- Tests cover each row of the Self-healing table.
