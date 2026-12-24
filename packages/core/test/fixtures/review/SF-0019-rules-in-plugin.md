## Review

### Round 1 (2026-12-02 23:58) - approved

- Checks: `pnpm typecheck`, `pnpm test` (142 pass), `pnpm build:check` (dist current), `pnpm lint`, `pnpm format:check` all pass.
- Acceptance met: builder, reviewer and planner prompts mention `RULES.md` only when present (tests cover both cases); `packages/sf/CLAUDE.md` filled; README updated; `dist/` committed.
- nit: `packages/sf/src/agents/rules.ts:11` the `scope` text for the README is the only variation; fine, but the resolver and reviewer lines now say "Read ... first" in two sentences (rules, then config) — harmless.
- nit: the resolver also gets the rules lines (declared assumption in the Log); reasonable, slightly beyond the task text.
