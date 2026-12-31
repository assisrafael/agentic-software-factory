## Review

### Round 1 (2026-12-03 00:35) - approved

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (142 pass), `pnpm build:check` all pass; the 3 mod tests in `hooks/register.test.tsx` cover click-open, ✕ close, view error and a vanished item.

- nit: `packages/sf/hooks/register.test.tsx` has no test for a project row click or for the no-pane fallback (`isPlaced` false, `$.ui.log`); both paths are implemented in `register.tsx` (`openItem`).
- nit: `packages/sf/hooks/register.tsx` `loadItem`: any failure after a good read marks the item "gone", including a transient view error (e.g. a failed spawn). The next successful poll recovers it, so it is harmless.
- nit: the `Button` rows add no visible hover/focus cue; the task allows that only if the surface offers none, which the log does not state.
