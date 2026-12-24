## Review

### Round 1 (2026-12-03 03:17) - approved

Checks, run in the worktree at 2374f75: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build:check` (no `dist/` diff), `pnpm smoke` all exit 0; `pnpm test` 221/221 pass. `grep -rl '/root/' examples/factory/projects examples/factory/tasks` on the control copy lists only SF-0054 and SF-0026; `dispatch.mjs dry-run` from `examples/factory` runs clean ("nothing to do"). The branch carries no task/project file changes (only `examples/factory/README.md`), as required.

Acceptance criteria: all four met. The new pass test (`packages/sf/test/pass.test.ts`, "a started task carries no machine path") checks `repo:`, no `worktree:` field and no `root` path anywhere in the file after a builder start.

- nit: `packages/sf/src/lib.ts:79` (`repoProblem`) still writes `looked at <absolute path>` into the Log when it blocks a task for an unusable repo, and several Log lines interpolate raw git errors (`errMessage(e)` in `pass.ts:288`, `merge.ts:263,545`, `builder.ts:165`), which can contain absolute paths. Not covered by the criteria (error paths only), but it is the same class of leak the task removes; consider writing the repo reference only, or stripping the workspace root.
- nit: `packages/sf/src/lib.ts` `finish()` (~line 285) and `packages/sf/src/projects.ts` (`stopAgents`, `cancelTask`) call `worktreeOf(t)` and so re-read `config.yml`, although `finish` already has `cfg`. Pass `cfg` for consistency with the other callers.
- nit: `packages/sf/src/agents/reviewer.ts:88` now throws `worktree missing: <worktree>`, and the `say()` lines in `merge.ts` print the repo name instead of its path. This is fine for the Log but makes the dispatcher log less useful for debugging a missing worktree; consider keeping the real path in the dispatcher log only.
- nit: a task that is in flight with a `worktree:` already stored is now located by `<worktree_dir>/<task name>`. This matches what the engine creates, but a changed `git.worktree_dir` mid-flight would orphan it. The README says the path is derived, so this is documented; no action needed.
- info: origin/main is 3 commits ahead (#56, #58, #59; #59 rebuilds `dist/` on commit and merge), so a `dist/` conflict is possible at merge time; the dispatcher's sync/resolver handles it.
