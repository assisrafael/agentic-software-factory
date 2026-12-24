## Review

### Round 1 (2026-12-02 11:19) - changes_requested

- **must-fix** `packages/sf/src/wake.mjs`, `packages/sf/src/errorlog.mjs` (imported at `packages/sf/src/dispatch.ts:19`): the Goal says no `.mjs` is left under `packages/sf/src/` except `view`/`watch`, but these two remain. Convert them to TypeScript (with a test for the pure parts if any) and rebuild `dist/`, or get the Goal amended if they are meant to stay.
- Checks: `pnpm typecheck` passes; `pnpm test` 74/74 pass; `pnpm build` passes and leaves `packages/sf/dist` identical to the committed one (no diff).
- Acceptance: `dispatch.mjs dry-run` and `project list` run correctly on the sample factory and give the expected output; `project.test.ts` covers approve/done/cancel/pause/resume as required.
- nit: the SF-0009 and SF-0010 task files differ from the base, but those changes come from PRs already merged on `origin/main`, so they are not a scope problem.

### Round 2 (2026-12-02 11:20) - approved

- Round 1 must-fix resolved: `wake` and `errorlog` are now `.ts`; only `view.mjs` and `watch.mjs` remain `.mjs` under `packages/sf/src/`. `errorlog` is a build entry and the sidebar hook runs `dist/errorlog.mjs`.
- Checks: `pnpm typecheck` passes; `pnpm test` 76/76 pass; `pnpm build` passes and leaves `packages/sf/dist` identical to the committed one (clean `git status`).
- Acceptance: `dist/dispatch.mjs` `dry-run`, `project list` and `status` output on the sample factory is identical to the pre-task dist (diffed against 807fd17). `test/projects.test.ts` covers approve/done/cancel/pause/resume.
- nit: `packages/sf/src/errorlog.ts:3,16,50` comments and the usage string still mention `lib.mjs` / `errorlog.mjs`; `lib` is now `lib.ts`.
- nit: `packages/sf/build.mjs:9` `tsAgents` now contains every agent, so the `.ts`/`.mjs` conditional on the agent entries is dead and can be removed.
