---
status: todo
repo: /root/workspace
depends_on: [SF-0022, SF-0013]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/pass.ts]
---

# Dispatcher restarts itself on a plugin version change

## Goal
After a plugin update or a merged engine change, the dispatcher restarts onto the new code once in-flight agents have finished.

## Details
The dispatcher records the plugin version (from `plugin.json`) and the `dist/` content hash at start. Each pass compares them; on a change it stops starting new agents, waits until no agent is running, runs `pnpm build` first when the sources in `src/` are newer than `dist/` (only when the build tooling is available, otherwise log and continue on the old code), then re-executes itself detached and exits, releasing the lock. Log each step. A failed build keeps the old process running and says so. Tests with the restart action injected.

## Acceptance criteria
- Changing the version in a fixture plugin.json makes a test dispatcher drain, then call the restart hook exactly once.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
