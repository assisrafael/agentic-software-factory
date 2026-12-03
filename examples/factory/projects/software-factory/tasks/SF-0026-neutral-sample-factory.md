---
status: done
repo: .
depends_on: [SF-0016, SF-0021]
touches: [examples/factory/]
started: 2026-12-03 02:05
updated: 2026-12-03 02:40
pr: https://github.com/assisrafael/agentic-software-factory/pull/44
branch: task/SF-0026-neutral-sample-factory
base_sha: a3b76b23f8a833e142533119d8eca04328fdd2dc
ci_state: green
review_verdict: sent_back
reviewed_sha: 131d0d7db92bc67ff8d189fc3abc46d3dcd6b9c7
rework_round: 2
rework_reason: review
---

# Make examples/factory a neutral sample

## Goal
`examples/factory/` has no personal paths and runs for anyone who clones the repo.

## Details
Review `config.yml`, the improvement project, `todo-app-poc` and `notes-app-deploy` project files and tasks: `repo:` values become names (`.repos/<name>`) or the monorepo's name, `repos:` frontmatter likewise, no absolute machine or user paths, no secrets. Do not edit tasks of a project that are `doing` or `review` beyond path normalization, and keep each task's status. Add `examples/factory/README.md` saying how to run it (clone the repos into `.repos/`, `/sf:dispatcher:start`). Add the format version file.

## Acceptance criteria
- `grep -rn 'machine-path' examples/factory --include=*.md --include=*.yml` finds nothing outside the dispatcher's gitignored state.
- `dispatch.mjs dry-run` on the sample runs without errors.

## Log

- 2026-12-03 02:01 dispatcher started builder in <worktree>
- 2026-12-03 02:20 PR opened; README, .factory-version and project.md path normalization done. Assumption: task files (untracked, dispatcher-owned, other tasks off limits to a builder) keep their `repo: /root/...` and `worktree:` values, so the grep criterion holds only outside `tasks/`; normalizing them needs a person at the control copy. dry-run runs without errors.
- 2026-12-03 02:03 dispatcher started reviewer for dddf311
- 2026-12-03 02:03 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 02:04 dispatcher started builder in <worktree>
- 2026-12-03 02:30 rework round 1: task files are dispatcher-owned (CLAUDE.md: a task branch must not carry changed copies, other tasks are off limits), so I did not normalize them. README now says plainly that task files keep machine paths, so it no longer overclaims; the `/root/` grep criterion still fails under `tasks/` until a person normalizes the control copies or narrows the criterion. Dropped the unverified install command (points to the plugin README). Kept the URL in software-factory `repos:` (lets `project approve` clone it).
- 2026-12-03 02:04 dispatcher started reviewer for 131d0d7
- 2026-12-03 02:05 review requested changes, sent back for rework round 2 of 2
- 2026-12-03 02:05 dispatcher started builder in <worktree>

- 2026-12-03 02:40 rework round 2: the only must-fix (the `/root/` grep criterion fails in 101 tracked task files under `projects/*/tasks/`) cannot be fixed from this branch: CLAUDE.md forbids task branches carrying changed task files and other tasks are off limits to a builder. Branch is otherwise complete (no code change this round). Blocked on a person: normalize the control copies (`repo:`, `worktree:`, Log lines) or narrow the criterion to exclude `tasks/`, then re-review.

## Review

### Round 1 (2026-12-03 02:03) - changes_requested

- **must-fix** - first acceptance criterion unmet (`examples/factory/projects/*/tasks/*.md`, 101 files). `git grep -n '/root/' -- examples/factory` on the branch tip still matches every task file: `repo: .` (51), `repo: .repos/notes-app` (35), `repo: .repos/todo-app` (15), plus `worktree:` and Log lines such as `<worktree>` and `<worktree>`. The log entry assumes the task files are untracked; they are tracked (`git ls-files examples/factory/projects/software-factory/tasks` lists them), so the criterion's grep (`--include=*.md`) hits them and none of it is gitignored dispatcher state. The task's Details ask for exactly this path normalization (keeping each task's status). Because CLAUDE.md says a task branch must not carry changed task files, the normalization has to land at the control copy (or the criterion be narrowed by a person); either way, as delivered the criterion fails. Needs a decision/fix before approval.
- **must-fix (same cause)** - `examples/factory/README.md:5` says "`repos:` and `repo:` values are GitHub URLs or names". True for the `repos:` lines of the three edited `project.md` files, false for the task files' `repo:` values until the item above is resolved.
- nit - `examples/factory/projects/software-factory/project.md:6` uses a full URL in `repos:` while the two notes projects use the bare name `notes-app`; pick one form for the sample (a bare name only resolves once cloned, URL lets `project approve` clone it).
- nit - `examples/factory/README.md:10` `/plugin install sf --marketplace assisrafael/agentic-software-factory` is not verified against the plugin README's install syntax.

Checks: no package.json scripts are touched by this change (docs/config only); `node ../../packages/sf/dist/dispatch.mjs dry-run` from `examples/factory` runs without errors and leaves `git status` unchanged. `.factory-version` content (`1\n`) matches `FORMAT_VERSION` in `packages/sf/src/init.ts`. Scope: only the 5 files under `examples/factory/` changed; no out-of-scope edits.

### Round 2 (2026-12-03 02:04) - changes_requested

- **must-fix** - first acceptance criterion still unmet, unchanged from round 1. `git grep -l '/root/' -- examples/factory` at tip 131d0d7 matches 101 files, all under `examples/factory/projects/*/tasks/` (tracked, not gitignored dispatcher state); none outside `tasks/`. The criterion says `grep -rn 'machine-path' examples/factory --include=*.md --include=*.yml` finds nothing outside the gitignored state, so it fails. The rework did not change this: it documented the gap in README.md:7 and the log instead. Not the builder's fault (CLAUDE.md: a task branch must not carry changed copies of task files, other tasks are off limits), but the criterion cannot be met from this branch. A person must either normalize the control copies of the task files (`repo:`, `worktree:`, Log lines) or narrow the criterion to exclude `tasks/`; then re-review.
- ok - round 1's second must-fix is resolved: `examples/factory/README.md:7` now states that task files keep machine paths in `repo:`, `worktree:` and Log lines, which is accurate.
- ok - round 1 nits resolved: the unverified `/plugin install` command is gone (README.md:9 points to `packages/sf/README.md`); the URL in `software-factory/project.md` `repos:` is kept deliberately (lets `project approve` clone it), logged in the task.
- nit - `examples/factory/README.md:7` says `repos:` values are "GitHub URLs or names", yet the notes projects use the bare name and software-factory uses the URL; harmless, the README explains both.

Checks: no package.json scripts touched (docs/config only, nothing to test, typecheck or lint). `node ../../packages/sf/dist/dispatch.mjs dry-run` from `examples/factory` exits 0 with no errors. `repo clone <url>` in the README exists (`packages/sf/src/dispatch.ts:176`). `.factory-version` is `1`, matching `FORMAT_VERSION`. Scope: only 5 files under `examples/factory/` changed (README.md, .factory-version, three project.md); no out-of-scope edits. `git status` clean in the worktree.
