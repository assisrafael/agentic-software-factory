---
status: done
repo: .
depends_on: [SF-0012, SF-0003]
touches: [packages/sf/commands/, packages/sf/hooks/register.tsx, packages/sf/README.md, README.md]
started: 2026-12-02 16:43
updated: 2026-12-02 16:49
branch: task/SF-0013-point-consumers-at-dist
pr: https://github.com/assisrafael/agentic-software-factory/pull/25
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 2a267ad2caab6ae1729749b799bc95ed15b3b71c
rework_round: 1
rework_reason: review
conflict_round: 1
---

# Point commands, sidebar mod and READMEs at dist/

## Goal
Everything that ran `src/*.mjs` runs `dist/*.mjs` instead.

## Details
Update every command in `packages/sf/commands/**` (`${CLAUDE_PLUGIN_ROOT}/dist/...`), the sidebar mod's `view.mjs` lookup (only the path suffix here; locating the plugin is SF-0025), and the README and root README (layout, dispatcher commands, agents). State in the rules that `src/` holds TypeScript and `dist/` is what runs and is committed.

## Acceptance criteria
- `grep -rn 'src/.*\.mjs' packages/sf README.md` finds no stale references.
- `/sf:status` instructions run the built `dist/` scripts successfully.

## Log
- 2026-12-02 rework round 1: reworded README lines 11/176, header comments in src/{watch,view}.mjs and metrics.ts now say dist/, types comment named; grep for src/*.mjs is clean, tests, typecheck and build:check pass.

- 2026-12-02 16:42 dispatcher started builder in <worktree>
- 2026-12-02 17:00 builder: commands, register.tsx and READMEs now point at dist/*.mjs; tests pass (96); PR #25 opened. Assumption: the acceptance grep still matches two README lines only through a greedy regex spanning `src/` and a later `.mjs`; no stale paths.
- 2026-12-02 16:43 dispatcher started reviewer for f81c343
- 2026-12-02 16:43 review requested changes, sent back for rework round 1 of 2
- 2026-12-02 16:43 dispatcher started builder in <worktree>
- 2026-12-02 16:44 dispatcher started reviewer for ab64344
- 2026-12-02 16:44 review approved (round 2), waiting for your merge
- 2026-12-02 16:44 PR https://github.com/assisrafael/agentic-software-factory/pull/25 labeled approved
- 2026-12-02 16:45 PR https://github.com/assisrafael/agentic-software-factory/pull/25 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:45 merging the base branch conflicted in README.md, packages/sf/README.md, packages/sf/commands/dispatcher/pause.md, packages/sf/commands/dispatcher/resume.md, packages/sf/commands/dispatcher/start.md, packages/sf/hooks/register.tsx, packages/sf/src/view.mjs, packages/sf/src/watch.mjs; started a resolver (round 1 of 5)

- 2026-12-02 resolver: kept dist/ paths in READMEs, commands and register.tsx (took main's prettier-formatted register.tsx and re-pointed it at dist/view.mjs), kept main's new lint/format README bullet, fixed `task done` example to dist/dispatch.mjs, deleted src/view.mjs and src/watch.mjs (converted to .ts on main); typecheck, lint, format, tests (105) and build all pass
- 2026-12-02 16:46 conflicts resolved at 2a267ad; the new tip gets a new review
- 2026-12-02 16:46 pushed task/SF-0013-point-consumers-at-dist to PR https://github.com/assisrafael/agentic-software-factory/pull/25
- 2026-12-02 16:46 dispatcher started reviewer for 2a267ad
- 2026-12-02 16:46 review approved (round 2), waiting for your merge
- 2026-12-02 16:46 PR https://github.com/assisrafael/agentic-software-factory/pull/25 labeled approved
- 2026-12-02 16:49 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 16:49 done: PR merged
- 2026-12-02 16:49 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 16:43) - changes_requested

Checks: `pnpm test` 96/96 pass, `pnpm typecheck` clean, `pnpm build:check` leaves dist unchanged, `node dist/dispatch.mjs status` runs from examples/factory. Command, register.tsx and root README edits are correct.

- **must-fix** `packages/sf/README.md:11` and `:176`: acceptance criterion 1 is literally unmet. `grep -rn 'src/.*\.mjs' packages/sf README.md` still matches these two lines (greedy `src/` ... later `.mjs`), as the builder noted. Reword so the grep is clean (e.g. line 176: "`view` (TypeScript source, built to `dist/view.mjs`)"; line 11: avoid `src/` before `.mjs` on the same line, e.g. split the sentence).
- **must-fix** `packages/sf/src/watch.mjs:3,5`, `src/view.mjs:4,5`, `src/metrics.ts:3-5,8`: header comments still tell people to run `node src/watch.mjs`, `node src/view.mjs ...`, `node src/metrics.mjs` and say "src/view.mjs"; same grep matches them and they are stale usage instructions. Change to `dist/`. (src is outside `touches`, but the criterion requires it; changing dist then needs a rebuild, since `dist/view.mjs` embeds these comments.)
- **nit** `packages/sf/types/index.d.ts:1`: "buildView in src/view" is vague; name `src/view.mjs`/its real file.

### Round 2 (2026-12-02 16:44) - approved

Checks: `pnpm test` 96/96 pass, `pnpm typecheck` clean, `pnpm build:check` leaves dist unchanged, `git status` clean. Both round 1 must-fixes are resolved: README lines 11/176 and the src header comments now say `dist/`.

- **nit** `packages/sf/dist/view.mjs:1,326`, `dist/watch.mjs:426,646,733`: `grep -rn 'src/.*\.mjs' packages/sf README.md` still matches esbuild's generated `// packages/sf/src/view.mjs` source-path markers in the bundles. These are not stale usage instructions and cannot be removed without changing the build; consider scoping the criterion's grep to exclude `dist/`.
- **nit** `packages/sf/types/index.d.ts:1`: "buildView in the view source" is still vague; name the file (`src/view.mjs`) if the grep allows, or leave as is.

### Round 2 (2026-12-02 16:46) - approved

Checks on tip 2a267ad (after merge of main): `pnpm test` 105/105 pass, `pnpm typecheck` clean, `pnpm lint` clean, `pnpm format:check` clean, `pnpm build:check` leaves dist unchanged, `git status` clean. `grep -rn 'src/.*\.mjs' packages/sf README.md` outside `dist/` finds nothing; commands, register.tsx and READMEs point at `dist/*.mjs`.

- **nit** `packages/sf/dist/*.mjs`: the acceptance grep still matches esbuild's generated `// packages/sf/src/...mjs`-style source markers in the bundles if present; not stale usage and unremovable without changing the build. Consider excluding `dist/` from the criterion's grep.
