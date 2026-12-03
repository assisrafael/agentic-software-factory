---
status: done
repo: .
depends_on: [SF-0012]
touches: [packages/sf/src/view.mjs, packages/sf/src/view.ts, packages/sf/types/index.d.ts]
started: 2026-12-02 16:42
updated: 2026-12-02 17:28
pr: https://github.com/assisrafael/agentic-software-factory/pull/26
branch: task/SF-0046-view-task-and-project-read
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: e7bfa5a86ae61e9b26788ed56af5ab47d59925c3
conflict_round: 2
---

# Let the view read one task or project for the sidebar overlay

## Goal
`view.mjs task <name>` and `view.mjs project <id or name>` print one task file or one `project.md` as JSON, so the sidebar can show it in a details overlay without reading files itself.

## Details
The sidebar (a mod) gets all its data from `view.mjs`. For the task overlay (SF-0047) add two read-only actions, in the same module the terminal dashboard shares:
- `node view.mjs task <name>` prints `{ "kind": "task", "name", "title", "project", "frontmatter": { ... }, "body": "<markdown after the frontmatter>", "updated": <mtime ms> }`. `<name>` is a task file name without `.md`, or a unique id prefix such as `SF-0042`.
- `node view.mjs project <id or name>` prints the same shape with `"kind": "project"` for the project's `project.md` (its `id` as `project`).
- Frontmatter values come back as strings, with control characters stripped as the rest of the view does; a body larger than 200 KB is cut with a trailing note. A name that is not a plain task or project name (path separators, `..`, empty) is refused; the actions only read files that `listTasks` and `listProjects` already know.
- An unknown or ambiguous name prints `{ "error": "<message>" }` and exits 0, so the pane can show it. Update the view's types in `types/index.d.ts` with the new result type.

## Acceptance criteria
- Tests (`node:test`) with a fixture factory cover: a task by full name and by id prefix, a project by id and by name, an unknown name, an ambiguous prefix, a path-traversal attempt, a large body, and control characters in a value.
- Nothing is written, and the existing actions (`json`, `pause`, `resume`, `start`, `stop`) behave as before.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

## Log

- 2026-12-02 16:42 dispatcher started builder in <worktree>
- 2026-12-02 17:05 assumption: touches names view.ts but the module is view.mjs; changed that. Prefix match is case-insensitive.
- 2026-12-02 17:05 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/26; typecheck, test (106) and build pass
- 2026-12-02 16:43 dispatcher started reviewer for 02bc474
- 2026-12-02 16:43 review approved (round 1), waiting for your merge
- 2026-12-02 16:43 PR https://github.com/assisrafael/agentic-software-factory/pull/26 labeled approved
- 2026-12-02 16:43 PR https://github.com/assisrafael/agentic-software-factory/pull/26 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:43 merging the base branch conflicted in packages/sf/README.md, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs, packages/sf/src/view.mjs; started a resolver (round 1 of 5)
- 2026-12-02 16:44 conflicts resolved at 9cf700a; the new tip gets a new review
- 2026-12-02 16:44 pushed task/SF-0046-view-task-and-project-read to PR https://github.com/assisrafael/agentic-software-factory/pull/26
- 2026-12-02 16:44 dispatcher started reviewer for 9cf700a
- 2026-12-02 16:45 review approved (round 1), waiting for your merge
- 2026-12-02 16:45 PR https://github.com/assisrafael/agentic-software-factory/pull/26 labeled approved
- 2026-12-02 16:49 PR https://github.com/assisrafael/agentic-software-factory/pull/26 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:49 merging the base branch conflicted in packages/sf/README.md, packages/sf/types/index.d.ts; started a resolver (round 2 of 5)
- 2026-12-02 16:49 conflicts resolved at e7bfa5a; the new tip gets a new review
- 2026-12-02 16:49 pushed task/SF-0046-view-task-and-project-read to PR https://github.com/assisrafael/agentic-software-factory/pull/26
- 2026-12-02 16:49 dispatcher started reviewer for e7bfa5a
- 2026-12-02 16:50 review approved (round 1), waiting for your merge
- 2026-12-02 16:50 PR https://github.com/assisrafael/agentic-software-factory/pull/26 labeled approved
- 2026-12-02 17:28 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 17:28 done: PR merged
- 2026-12-02 17:28 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 16:43) - approved
- Checks: `pnpm typecheck`, `pnpm test` (106 pass, 0 fail) and `pnpm build:check` (dist matches the build) all pass; `git status` clean afterwards.
- Acceptance criteria met: `task` and `project` actions, error objects with exit 0, plain-name guard, 200 KB cut, control-character stripping, `DetailView` type, tests for each listed case, existing actions unchanged.
- nit: `packages/sf/src/view.mjs` `projectDetail` calls `listProjects()` twice; one call would do.
- nit: `cleanBody` keeps `\t`/`\n` but the strip regex drops `\r` only via the later normalisation; fine, but a short comment on that order would help.
- 2026-12-02 17:20 resolver: merged main (view/watch converted to TypeScript); ported taskDetail/projectDetail and the task/project actions into src/view.ts (src/view.mjs removed), updated test and types paths, README keeps both texts, dist rebuilt; typecheck, test, lint, format pass

### Round 1 (2026-12-02 16:44) - approved
- Reviewed tip 9cf700a (merge of main into the branch). Checks all pass: `pnpm typecheck` clean; `pnpm test` 115 pass, 0 fail; `pnpm lint` and `pnpm format:check` clean; `pnpm build:check` clean (dist matches the build); `git status` clean afterwards.
- Acceptance criteria met: `task`/`project` actions in `packages/sf/src/view.ts` (`taskDetail`, `projectDetail`), `{ error }` with exit 0, plain-name guard, only names known to `listTasks`/`listProjects`, 200 KB cut with note, control-character stripping, `DetailView` in `types/index.d.ts`, tests in `packages/sf/test/view-detail.test.ts`, read-only, existing actions untouched, `dist/` committed.
- Scope: the large diff against the base comes from merging main (TypeScript conversion, human tasks, lint/format); the two task-file changes under `examples/factory/` also come from main, not from this branch's own commits.
- nit: `packages/sf/src/view.ts:359-361` `cleanBody`: the first regex range `\x0b-\x1f` already contains `\r` (0x0d), so `\r` is stripped there and the following `.replace(/\r\n?/g, '\n')` never matches (dead). Remove it, or exclude `\r` from the first regex if lone `\r` should become a line break.
- Merge resolved: `packages/sf/README.md` and `packages/sf/types/index.d.ts` took main's `dist/*.mjs` wording and kept this task's `task`/`project` read-only actions in the dashboard paragraph; typecheck, lint, format, build and tests pass.

### Round 1 (2026-12-02 16:49) - approved
- Reviewed tip e7bfa5a (merge of main into the branch). Checks pass: `pnpm typecheck` clean; `pnpm test` 115 pass, 0 fail; `pnpm lint` and `pnpm format:check` clean; `pnpm build:check` clean (dist matches the build); `git status` clean afterwards.
- Acceptance criteria met: `task`/`project` read-only actions in `packages/sf/src/view.ts`, `{ error }` with exit 0, plain-name guard, 200 KB cut, control-character stripping, result type in `types/index.d.ts`, tests in `packages/sf/test/view-detail.test.ts`, `dist/` committed.
- Scope: the large diff comes from merging main; nothing unrelated added by this task.
- nit: `packages/sf/src/view.ts` `cleanBody` (line ~359): the first regex range `\x0b-\x1f` already contains `\r`, so the following `.replace(/\r\n?/g, '\n')` never matches (dead). Remove it, or exclude `\r` from the first range.
