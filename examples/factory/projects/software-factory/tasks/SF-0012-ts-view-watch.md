---
status: doing
repo: /root/workspace
depends_on: [SF-0011]
touches: [packages/sf/src/view.mjs, packages/sf/src/watch.mjs]
started: 2026-12-02 15:11
updated: 2026-12-02 15:11
branch: task/SF-0012-ts-view-watch
worktree: /root/.worktrees/SF-0012-ts-view-watch
base_sha: 8b483051faca3c4a27769326a7c3aeb114920a17
---

# Convert view and watch to TypeScript on core

## Goal
`view` and `watch` are TypeScript and read files only through `@software-factory/core`.

## Details
Convert both; use core for task, project and config access. The type check is now strict across `packages/sf/src/`; drop any `allowJs` leniency from SF-0001. Unit-test `buildView` on a fixture factory and the control-character stripping.

## Acceptance criteria
- No `.mjs` file remains under `packages/sf/src/`; `pnpm typecheck` strict passes.
- `pnpm test`, `pnpm build` pass; `node packages/sf/dist/view.mjs json` outputs the same shape as before.

## Log

- 2026-12-02 11:34 dispatcher started builder in /root/.worktrees/SF-0012-ts-view-watch
- 2026-12-02 11:35 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10pm (UTC)); back to todo, new agents wait until 15:11 UTC
- 2026-12-02 15:11 dispatcher started builder in /root/.worktrees/SF-0012-ts-view-watch
- 2026-12-02 merge resolver: resolved packages/sf/src/view.ts and watch.ts by keeping the TS typed versions and adding main's agentsLine/liveAgentCounts (typed); rebuilt dist; typecheck and tests pass
