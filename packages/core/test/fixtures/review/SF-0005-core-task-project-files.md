## Review

### Round 1 (2026-12-02 10:38) - approved

Checks: `pnpm typecheck` clean; `pnpm test` 16/16 pass; `pnpm build:check` (build, then `git diff --exit-code packages/sf/dist`) clean, so `dist/` is committed and current; `node packages/sf/dist/dispatch.mjs status` lists the sample factory's tasks. Worktree `git status` clean.

Acceptance: all moved functions and constants are in `packages/core/src/tasks/` with `Task`/`Project` interfaces and a `FactoryContext`; `lib.mjs` imports from core and binds the context to `CONTROL`; the status-event side effect stays in the `lib.mjs` `setFields` wrapper. Tests cover round trip, unknown fields/comments, log append, dependency resolution by name and id, projects with and without tasks. No out-of-scope changes.

- nit: `packages/core/src/tasks/frontmatter.ts` (`setFields`): the key is interpolated into a `RegExp` unescaped. Same as before the move; harmless for current keys.
- nit: `packages/core/src/tasks/files.ts` (`listProjects`): `String(fm.priority)` for a missing priority gives "undefined", which falls back to `medium` correctly, but a direct `fm.priority ?? ""` would be clearer.
