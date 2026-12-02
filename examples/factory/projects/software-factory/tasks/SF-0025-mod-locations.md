---
status: todo
repo: /root/workspace
depends_on: [SF-0017, SF-0013]
touches: [packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
---

# Sidebar mod finds view and the factory from plugin and factory locations

## Goal
The mod no longer relies on relative paths from the session folder.

## Details
Replace the hard-coded `VIEWS` candidates in `hooks/register.tsx` with the plugin root (`$CLAUDE_PLUGIN_ROOT` or the mod's own location) to find `dist/view.mjs`, and pass the factory folder (`$FACTORY_CONTROL`, else the session folder when it has `config.yml` and `projects/`, else a clear "no factory here" panel) to it. Same order as core's locations. The planner indicator keeps working. If the mod cannot be run here, write down how it was checked.

## Acceptance criteria
- No relative `../../packages/sf` path remains in `hooks/register.tsx`.
- With no factory in the session folder the panel says so instead of erroring.
- The TSX type-checks (`pnpm typecheck` includes it).
