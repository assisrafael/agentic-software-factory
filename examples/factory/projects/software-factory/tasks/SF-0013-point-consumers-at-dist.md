---
status: todo
repo: /root/workspace
depends_on: [SF-0012, SF-0003]
touches: [packages/sf/commands/, packages/sf/hooks/register.tsx, packages/sf/README.md, README.md]
---

# Point commands, sidebar mod and READMEs at dist/

## Goal
Everything that ran `src/*.mjs` runs `dist/*.mjs` instead.

## Details
Update every command in `packages/sf/commands/**` (`${CLAUDE_PLUGIN_ROOT}/dist/...`), the sidebar mod's `view.mjs` lookup (only the path suffix here; locating the plugin is SF-0025), and the README and root README (layout, dispatcher commands, agents). State in the rules that `src/` holds TypeScript and `dist/` is what runs and is committed.

## Acceptance criteria
- `grep -rn 'src/.*\.mjs' packages/sf README.md` finds no stale references.
- `/sf:status` instructions run the built `dist/` scripts successfully.
