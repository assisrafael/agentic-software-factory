---
status: todo
repo: /root/workspace
depends_on: [SF-0017, SF-0013]
touches: [packages/sf/src/agents/, packages/sf/README.md, packages/sf/CLAUDE.md]
---

# Agents read the rules from the plugin plus an optional RULES.md

## Goal
Agents follow the rules shipped in the plugin and the factory's own `RULES.md` when present.

## Details
Every agent prompt and the planner currently point at the README by path; make them reference the plugin's `README.md` and `CLAUDE.md` (located via the plugin root) and, if the factory folder has `RULES.md`, that too, stating it extends but cannot override the plugin rules. Fill `packages/sf/CLAUDE.md` (currently empty) with the conventions an agent in this package needs (TypeScript sources, rebuild `dist/`, tests). The plugin cache is read-only: agents never write there. Tests on prompt assembly with and without `RULES.md`.

## Acceptance criteria
- With a `RULES.md` in a temp factory, the builder and planner prompts mention it; without it they do not.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
