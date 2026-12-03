---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/agents/run.ts, packages/sf/test/]
---

# A reused pid is not mistaken for a running agent

## Goal
`isAlive` cannot report an unrelated process as a live builder after a restart or a container reboot.

## Details
Review finding: `isAlive(pid)` in `lib.ts` only checks that the pid exists (and is not a zombie). Agent records store `pid` and `started`; after a reboot a recycled pid makes a dead agent look alive, so its slot is never freed and its task never recovers.

- Record the process start time (field 22 of `/proc/<pid>/stat`, in clock ticks) when the agent starts, and compare it in `isAlive`; fall back to the old check where `/proc` is unavailable.
- Records without the new field keep working.

## Acceptance criteria
- A test with a fake `/proc` entry of a different start time reports not alive; a matching one reports alive; an old record without the field behaves as today.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
