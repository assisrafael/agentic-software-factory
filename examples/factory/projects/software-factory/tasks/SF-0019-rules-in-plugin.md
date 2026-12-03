---
status: done
repo: .
depends_on: [SF-0017, SF-0013]
touches: [packages/sf/src/agents/, packages/sf/README.md, packages/sf/CLAUDE.md]
started: 2026-12-02 23:57
updated: 2026-12-03 00:32
pr: https://github.com/assisrafael/agentic-software-factory/pull/38
branch: task/SF-0019-rules-in-plugin
base_sha: b6315192106b3c2331e64adb1675326ca9fd6be1
review_verdict: approved
reviewed_sha: 1a7758200303f7fedb52a35f6316cac6a40fe3ce
---

# Agents read the rules from the plugin plus an optional RULES.md

## Goal
Agents follow the rules shipped in the plugin and the factory's own `RULES.md` when present.

## Details
Every agent prompt and the planner currently point at the README by path; make them reference the plugin's `README.md` and `CLAUDE.md` (located via the plugin root) and, if the factory folder has `RULES.md`, that too, stating it extends but cannot override the plugin rules. Fill `packages/sf/CLAUDE.md` (currently empty) with the conventions an agent in this package needs (TypeScript sources, rebuild `dist/`, tests). The plugin cache is read-only: agents never write there. Tests on prompt assembly with and without `RULES.md`.

## Acceptance criteria
- With a `RULES.md` in a temp factory, the builder and planner prompts mention it; without it they do not.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-02 23:57 dispatcher started builder in <worktree>
- 2026-12-03 00:10 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/38 (assumption: resolver gets the same rules lines; scout unchanged)
- 2026-12-02 23:58 dispatcher started reviewer for 1a77582
- 2026-12-02 23:58 review approved (round 1), waiting for your merge
- 2026-12-02 23:58 PR https://github.com/assisrafael/agentic-software-factory/pull/38 labeled approved
- 2026-12-03 00:32 done: PR merged
- 2026-12-03 00:32 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 23:58) - approved

- Checks: `pnpm typecheck`, `pnpm test` (142 pass), `pnpm build:check` (dist current), `pnpm lint`, `pnpm format:check` all pass.
- Acceptance met: builder, reviewer and planner prompts mention `RULES.md` only when present (tests cover both cases); `packages/sf/CLAUDE.md` filled; README updated; `dist/` committed.
- nit: `packages/sf/src/agents/rules.ts:11` the `scope` text for the README is the only variation; fine, but the resolver and reviewer lines now say "Read ... first" in two sentences (rules, then config) — harmless.
- nit: the resolver also gets the rules lines (declared assumption in the Log); reasonable, slightly beyond the task text.
