---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/14
priority: high
repo: .
touches: []
started: 2026-12-02 16:24
updated: 2026-12-02 16:26
branch: task/SF-0048-lint-and-format
base_sha: 1c65b004227b6fd4b05fcd50895acc3e89561df0
review_verdict: approved
reviewed_sha: d1d4a4f9f22e290805b13bd125f61fb8e28ece23
conflict_round: 4
rework_round: 1
rework_reason: human
feedback_at: 2026-12-02T11:05:45Z
---

# Lint and format tooling

## Goal
`pnpm lint` and `pnpm format:check` exist, pass on the current code and say what to fix when they fail.

## Details
Add Biome (one dev dependency, one `biome.json`) covering `packages/*/src`, `packages/*/test`, `packages/sf/hooks` and the build script; leave `dist/`, `node_modules` and the factory's task and project files out. Root scripts: `lint` (`biome lint`), `format` (`biome format --write`) and `format:check` (`biome format`). Choose rules that match the existing style so the first run needs few changes; apply the formatter once in this task and keep unrelated logic changes out. Document the three scripts in the contributor docs or `packages/sf/README.md`.

## Acceptance criteria
- `pnpm lint` and `pnpm format:check` exit 0 on the repo; each fails on a deliberately bad file (shown in the Result).
- `pnpm typecheck`, `pnpm test` and `pnpm build:check` still pass; the diff of existing files is formatting only.

## Log

- 2026-12-02 10:53 dispatcher started builder in <worktree>
- 2026-12-02 11:10 Biome added, formatter applied once (dist rebuilt), PR opened. Assumed: style 2 spaces/single quotes/width 120; rules the code already violates turned off to avoid logic changes.
- 2026-12-02 10:54 dispatcher started reviewer for 8a903f9
- 2026-12-02 10:55 review approved (round 1), waiting for your merge
- 2026-12-02 10:55 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 11:01 PR https://github.com/assisrafael/agentic-software-factory/pull/14 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 11:01 merging the base branch conflicted in packages/sf/dist/watch.mjs, packages/sf/src/merge.mjs, packages/sf/src/metrics.ts, packages/sf/src/overlap.ts, packages/sf/src/view.mjs; started a resolver (round 1 of 5)
- 2026-12-02 11:02 conflicts resolved at 0efccd7; the new tip gets a new review
- 2026-12-02 11:02 pushed task/SF-0048-lint-and-format to PR https://github.com/assisrafael/agentic-software-factory/pull/14
- 2026-12-02 11:02 dispatcher started reviewer for 0efccd7
- 2026-12-02 11:03 review approved (round 1), waiting for your merge
- 2026-12-02 11:03 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 11:12 PR https://github.com/assisrafael/agentic-software-factory/pull/14 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 11:12 merging the base branch conflicted in packages/sf/dist/dispatch.mjs, packages/sf/dist/reviewer.mjs, packages/sf/src/agents/builder.ts, packages/sf/src/agents/resolver.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/lib.ts, packages/sf/src/merge.mjs; started a resolver (round 2 of 5)
- 2026-12-02 11:15 resolver: conflicts were formatting vs main's TS agent conversion (#13); took main's versions of builder/resolver/reviewer.ts, lib.ts, merge.mjs, re-applied `pnpm format`, regenerated dist with `pnpm build`; lint, format:check, typecheck, test (57) and build:check pass
- 2026-12-02 11:13 conflicts resolved at d29a8ce; the new tip gets a new review
- 2026-12-02 11:13 pushed task/SF-0048-lint-and-format to PR https://github.com/assisrafael/agentic-software-factory/pull/14
- 2026-12-02 11:13 dispatcher started reviewer for d29a8ce
- 2026-12-02 11:13 review approved (round 1), waiting for your merge
- 2026-12-02 11:13 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 11:15 PR https://github.com/assisrafael/agentic-software-factory/pull/14 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 11:15 merging the base branch conflicted in packages/sf/dist/dispatch.mjs, packages/sf/dist/planner.mjs, packages/sf/src/agents/planner.ts, packages/sf/src/agents/scout.ts; started a resolver (round 3 of 5)
- 2026-12-02 11:16 conflicts resolved at c45c14e; the new tip gets a new review
- 2026-12-02 11:16 pushed task/SF-0048-lint-and-format to PR https://github.com/assisrafael/agentic-software-factory/pull/14
- 2026-12-02 11:16 dispatcher started reviewer for c45c14e
- 2026-12-02 11:16 review approved (round 1), waiting for your merge
- 2026-12-02 11:17 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 11:24 paused by hand: no resolver or merge until the human puts it back to `review` (SF-0048 awaits the human PR comment feature; SF-0049 waits for SF-0048)
- 2026-12-02 16:16 back in review by hand: to test the human PR feedback pass on the review comment on PR 14 (use oxlint and oxfmt instead of Biome)
- 2026-12-02 16:16 PR https://github.com/assisrafael/agentic-software-factory/pull/14 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:16 merging the base branch conflicted in examples/factory/projects/software-factory/tasks/SF-0048-lint-and-format.md, packages/sf/dist/builder.mjs, packages/sf/dist/dispatch.mjs, packages/sf/dist/planner.mjs, packages/sf/dist/resolver.mjs, packages/sf/dist/reviewer.mjs, packages/sf/dist/scout.mjs, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs, packages/sf/hooks/register.tsx, packages/sf/src/agents/run.ts, packages/sf/src/agents/scout.ts, packages/sf/src/dispatch.ts, packages/sf/src/errorlog.ts, packages/sf/src/lib.ts, packages/sf/src/merge.ts, packages/sf/src/overlap.ts, packages/sf/src/pass.ts, packages/sf/src/projects.ts, packages/sf/src/view.mjs, packages/sf/src/watch.mjs, packages/sf/test/wake.test.mjs; started a resolver (round 4 of 5)
- 2026-12-02 16:17 conflicts resolved at 7dca88b; the new tip gets a new review
- 2026-12-02 16:17 pushed task/SF-0048-lint-and-format to PR https://github.com/assisrafael/agentic-software-factory/pull/14
- 2026-12-02 16:17 dispatcher started reviewer for 7dca88b
- 2026-12-02 16:17 review approved (round 1), waiting for your merge
- 2026-12-02 16:17 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 16:24 human feedback on PR https://github.com/assisrafael/agentic-software-factory/pull/14 from assisrafael (1 item(s)), sent back for rework round 1 of 2
- 2026-12-02 16:24 dispatcher started builder in <worktree>

- 2026-12-02 16:40 rework round 1: replaced Biome with oxlint + oxfmt per human PR comment (task text still says Biome; followed the reviewer). Lint rules the code already violates (no-control-regex, no-unused-vars, no-useless-escape) turned off to avoid logic changes.
- 2026-12-02 16:24 dispatcher started reviewer for d1d4a4f
- 2026-12-02 16:25 review approved (round 2), waiting for your merge
- 2026-12-02 16:25 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 16:26 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 16:26 done: PR merged
- 2026-12-02 16:26 removed worktree <worktree>

## Result
Rework round 1 (human comment on package.json:7, "use oxlint and oxformat instead of biome"): removed `@biomejs/biome` and `biome.json`; added `oxlint` and `oxfmt` dev dependencies, `.oxlintrc.json` (correctness errors; three rules off that existing code violates) and `.oxfmtrc.json` (same style: 2 spaces, single quotes, width 120, trailing commas). Scripts `lint`, `format`, `format:check` now call oxlint/oxfmt on the same paths; README line updated. Existing code needed no reformatting. Bad file (`var x = 1; if (x == 1) { debugger }`) fails `lint` (no-debugger) and `format:check`. lint, format:check, typecheck, test (96 pass), build:check all exit 0.

Original: PR #14. `pnpm lint`, `pnpm format:check`, `typecheck`, `test` (42 pass), `build:check` all exit 0. A deliberately bad file (`var x = 1; if (x == 1) { debugger }`) made `pnpm lint` fail (noDoubleEquals, noDebugger: 2 errors) and `pnpm format:check` fail (1 error with diff).

## Review

### Round 1 (2026-12-02 10:54) - approved
- Checks: `pnpm lint` exit 0, `pnpm format:check` exit 0, `typecheck` ok, `test` 42 pass / 0 fail, `build:check` exit 0. No file-mode changes; worktree clean.
- Scope: diff is biome.json, package.json, lockfile, one README line, formatting of src/test/hooks and the rebuilt dist. Matches the task.
- nit: `pnpm lint` prints 9 infos (e.g. `useTemplate` in packages/sf/test/run.test.ts:80). They do not fail the run; fine, or fix in a later task.
- nit: Result shows the bad-file demo but the diff of existing files was not checked for logic changes beyond the formatter; a spot check found none (tests and dist rebuild identical).

### Round 1 (2026-12-02 11:02) - approved
- Checks at 0efccd7: `pnpm lint` exit 0 (10 infos), `pnpm format:check` exit 0 (41 files), `typecheck` ok, `test` 51 pass / 0 fail, `build:check` exit 0. No file-mode changes; worktree clean.
- Scope: after the merge of main, the new files (metrics.ts, overlap.ts, their tests) come from main (#11) and are formatted. Biome config, scripts and README line match the task.
- nit: `pnpm lint` still prints infos (e.g. `useTemplate` in packages/sf/test/run.test.ts:80); they do not fail the run.

### Round 1 (2026-12-02 11:13) - approved
- Checks at d29a8ce: `pnpm lint` exit 0 (10 infos), `pnpm format:check` exit 0 (42 files), `typecheck` ok, `test` 57 pass / 0 fail, `build:check` exit 0. No file-mode changes; worktree clean.
- Scope: main's TS agent conversion (#13) taken as-is and reformatted; biome.json, scripts and README match the task.
- nit: `pnpm lint` still prints infos (e.g. `useTemplate` in packages/sf/test/run.test.ts:80); they do not fail the run.
- nit: Result says 42 tests; the current count is 57.

### Round 1 (2026-12-02 11:16) - approved
- Checks at c45c14e: `pnpm lint` exit 0 (10 infos), `pnpm format:check` exit 0 (43 files), `typecheck` ok, `test` 67 pass / 0 fail, `build:check` exit 0. No file-mode changes; worktree clean.
- Scope: main's scout/planner TS conversion (#12) taken as-is and reformatted; biome.json, scripts and README match the task.
- nit: `pnpm lint` still prints infos (e.g. `useTemplate` in packages/sf/test/run.test.ts:80); they do not fail the run.
- nit: Result says 42 tests; the current count is 67.

### Round 1 (2026-12-02 11:26) - approved
- Checks at c45c14e: `pnpm lint` exit 0 (10 infos), `pnpm format:check` exit 0, `typecheck` ok, `test` 67 pass / 0 fail, `build:check` exit 0. No file-mode changes beyond new/deleted files; worktree clean.
- Scope: biome.json, package.json, lockfile, README docs, formatting of src/test/hooks and rebuilt dist. Other changes in the diff come from merging main (TS conversions of agents, new tests), not from this task.
- nit: biome.json turns off several recommended rules (unused vars/imports, noExplicitAny, etc.) to avoid logic changes; acceptable, worth revisiting in a later task.
- nit: `pnpm lint` infos remain (e.g. `useTemplate` at packages/sf/test/run.test.ts:80); they do not fail the run.

### Round 1 (2026-12-02 16:17) - approved
- Checks at 7dca88b: `pnpm lint` exit 0 (10 infos), `pnpm format:check` exit 0 (47 files), `typecheck` ok, `test` 96 pass / 0 fail, `build:check` exit 0. No unexpected file-mode changes; worktree clean.
- Scope: biome.json, scripts, README docs, formatting and rebuilt dist; other changes come from merging main.
- nit: the PR 14 review comment asks for oxlint/oxfmt instead of Biome. The task file (Goal/Details) specifies Biome and is unchanged, so the criteria are met as written; if the human wants the switch, the task text needs updating first.
- nit: `pnpm lint` infos remain (e.g. `useTemplate` at packages/sf/test/run.test.ts:80); they do not fail the run.
- nit: Result says 42 tests; the current count is 96.

### Round 1 (2026-12-02 16:24) - changes_requested

source: human (PR https://github.com/assisrafael/agentic-software-factory/pull/14). Treat every item as must-fix unless its text says otherwise.

- assisrafael (COMMENTED):
  - assisrafael, package.json:7:
    > We should use oxlint and oxformat instead of biome.

### Round 2 (2026-12-02 16:24) - approved
- Checks at d1d4a4f: `pnpm lint` exit 0, `pnpm format:check` exit 0 (46 files), `typecheck` ok, `test` 96 pass / 0 fail, `build:check` exit 0. Worktree clean, no unexpected mode changes.
- Human feedback addressed: Biome fully removed (no remaining references), oxlint + oxfmt added with `.oxlintrc.json` / `.oxfmtrc.json`, same scripts and paths, README line updated. A deliberately bad file made both `pnpm lint` and `pnpm format:check` exit 1.
- nit: task Goal/Details still say Biome (`biome lint`, `biome.json`); update the text to match the oxlint/oxfmt switch.
- nit: three oxlint rules are off (no-control-regex, no-unused-vars, no-useless-escape) to avoid logic changes; worth revisiting later.
