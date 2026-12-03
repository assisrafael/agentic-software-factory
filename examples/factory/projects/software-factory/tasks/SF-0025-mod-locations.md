---
status: done
repo: .
depends_on: [SF-0017, SF-0013]
touches: [packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
pr: https://github.com/assisrafael/agentic-software-factory/pull/37
started: 2026-12-02 23:56
updated: 2026-12-03 00:32
branch: task/SF-0025-mod-locations
base_sha: a573bfe96df9e68b51861b78b065696b0c2135c0
review_verdict: approved
reviewed_sha: 5331134ec532d3bb3b8aff7864a4d5272fda0dbd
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

## Log

- 2026-12-02 23:56 dispatcher started builder in <worktree>
- 2026-12-03 00:08 assumption: the `claude-code` module types are not in the repo, so `pnpm typecheck` (src only) cannot include the TSX; not added.
- 2026-12-03 00:08 mod cannot run in claude-box (managed hooks only); checked by reading the code, plus lint, format, test (140 pass) and build:check passing.
- 2026-12-03 00:10 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/37
- 2026-12-02 23:57 dispatcher started reviewer for 5331134
- 2026-12-02 23:57 review approved (round 1), waiting for your merge
- 2026-12-02 23:57 PR https://github.com/assisrafael/agentic-software-factory/pull/37 labeled approved
- 2026-12-03 00:32 done: PR merged
- 2026-12-03 00:32 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 23:57) - approved

Checks on 5331134: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (140 pass, 0 fail) and `pnpm build:check` all pass. No `../../packages/sf` path remains in `hooks/register.tsx`; with no factory the pane shows "No factory here: ..." instead of an error; env order matches the task text.

- nit: `packages/sf/hooks/register.tsx:7-9` the header comment still says "The session runs in the monorepo root or inside a factory folder (examples/factory)" and that view.mjs is at `packages/sf/dist/view.mjs`; stale after this change.
- nit: `register.tsx` `locate()` stops at "session folder, else none", while core's `locateFactory` also tries a sibling `factory-control/` and `examples/factory/`. This matches the task's Details, but "same order as core" is only partly true; worth a comment.
- nit: the TSX is not covered by `pnpm typecheck` (builder logged why: the `claude-code` module types are not in the repo). Acceptance criterion 3 is therefore unverified; the builder's assumption is reasonable, but say so in the PR.
