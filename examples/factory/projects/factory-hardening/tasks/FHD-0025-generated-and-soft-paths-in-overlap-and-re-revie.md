---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0007]
touches: [packages/sf/src/merge.ts, packages/sf/src/overlap.ts, packages/sf/src/lint.ts, packages/sf/config.example.yml, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 00:22
updated: 2026-12-05 00:33
branch: task/FHD-0025-generated-and-soft-paths-in-overlap-and-re-revie
base_sha: 48d6480c7b3382bab188950f4ff78a485b2ce3f1
pr: https://github.com/assisrafael/agentic-software-factory/pull/141
ci_seen: 6c91f5bd5a7f2f37a00205e1fe4a51b29bcdd904
ci_state: green
review_verdict: approved
reviewed_sha: 6c91f5bd5a7f2f37a00205e1fe4a51b29bcdd904
done_via: merged_by_dispatcher
---

# Generated and soft paths in overlap and re-review; lint stale touches (E4, E5, O4)

## Goal
Re-review and overlap holds stop counting generated and cheap-to-merge files. Findings E4, E5, O4.

## Details
- E4: `syncBranch` computes the overlap from raw `git diff` (`merge.ts:225-228`) without `dropGenerated()`, which the scheduler uses (`overlap.ts:107`). 5 of 6 "needs a new review" syncs named `packages/sf/dist/*.mjs` as changed on both sides. Filter `onBranch` and `baseChanged` through `dropGenerated`. Each needless re-review costs about 200k input tokens and 2 min.
- E5: 4,667 `held, overlaps` lines; by file `packages/sf/README.md` 904, `packages/sf/test/` 597, `lib.ts` 365, `dispatch.ts` 353; queue time median guardrails 568 min; only 28 real merge conflicts in total. Add `scheduler.soft_paths` (default `['**/README.md', '**/*.md', '**/test/**']`): never hold a task, left to the resolver. A directory `touches` entry overlaps only when the other side changed an existing file in it.
- O4: `lint` warns on non-glob `touches` entries that match no file in the repo's base for open (`todo`) tasks (27 stale `packages/sf/src/*.mjs` entries held 138 times on `view.mjs`).
Document in README ("The dispatcher" step 4, "Merging" step 3) and `config.example.yml`.

## Acceptance criteria
- Tests: a sync where only `dist/` changed on both sides carries the approval; a soft path never holds a task; directory `touches` rule; `lint` flags a stale `touches`.
- All repo checks pass.

## Log

- 2026-12-05 00:22 dispatcher started builder in <worktree>
- 2026-12-05 00:30 decision: scheduler.soft_paths needed a key in packages/core/src/config (types.ts, defaults.ts), a human-only path; added minimal lines there because the config type lives in core
- 2026-12-05 00:30 decision: Directory-touches rule: overlap is skipped only when the in-flight task's branch ADDED the file (tracked via diff-filter=A and untracked); the reverse direction (their directory vs my new file) is not checked since a fresh task has no branch
- 2026-12-05 00:30 decision: Soft paths affect only the scheduler footprint; re-review still uses overlap of non-generated files
- 2026-12-05 00:30 dispatcher pushed task/FHD-0025-generated-and-soft-paths-in-overlap-and-re-revie and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/141
- 2026-12-05 00:32 dispatcher started reviewer for 6c91f5b
- 2026-12-05 00:32 Reviewed diff 48d6480..6c91f5b: E4 (syncBranch uses dropGenerated), E5 (soft_paths + directory rule), O4 (lint stale touches), README steps 4 and 3, config.example.yml, tests for each acceptance item present. CI green on this tip; did not rerun checks.
- 2026-12-05 00:32 review approved (round 1), merging
- 2026-12-05 00:33 PR https://github.com/assisrafael/agentic-software-factory/pull/141 labeled approved
- 2026-12-05 00:33 PR https://github.com/assisrafael/agentic-software-factory/pull/141 (approved) merged into main on GitHub
- 2026-12-05 00:33 done: PR merged by the dispatcher
- 2026-12-05 00:33 removed worktree <worktree>

## Result

E4: syncBranch filters both diffs through dropGenerated, so dist/ changed on both sides carries the approval. E5: new scheduler.soft_paths (default **/README.md, **/*.md, **/test/**; in core config types/defaults + config.example.yml) dropped from every footprint; a directory touches entry overlaps only existing files of the other branch, not ones it added. O4: lint warns on non-glob touches of todo tasks that match no file in the repo base. README (dispatcher step 4, Merging step 3) updated. Tests added in merge/overlap/lint. typecheck, lint, format:check and full pnpm test (599) pass; dist rebuilt by the commit hook.

## Review

### Round 1 (2026-12-05 00:32) - reviewer run 5af4aa78

- **nit** `packages/sf/src/lint.ts:142` The stale-touches check reads the global config and WORKSPACE (loadConfig(), repoOf(t as never)) instead of the ctx passed to lint(), and uses a 'as never' cast. It works because the callers pass CONTROL, but a lint({control}) on another folder would resolve repos and base branch from the wrong factory. Also it warns on a touches entry naming a file the todo task itself will create (legit new file), so expect some false positives; acceptable per O4.

- **nit** `packages/sf/src/overlap.ts:150` Directory rule is one-directional: only MY directory entry skips files THEIR branch added. A declared directory entry on the in-flight side vs my new file, or two declared dirs, still overlap. The builder logged this as a decision; it matches the Details literally enough and keeps freshly started tasks (declared touches only) serialized.

- **info** `packages/core/src/config/types.ts:61` Edits packages/core/src (human-only path per CODEOWNERS, not in the task's touches) to add scheduler.soft_paths to the Config type and defaults. Necessary for the new key, minimal (1 line each) and logged by the builder; the owner reviews it via CODEOWNERS.

**Verdict: approved** (6c91f5b)
