---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/19
repo: /root/workspace
depends_on: [SF-0011]
touches: [packages/sf/src/pass.ts, packages/sf/src/overlap.ts, packages/sf/src/view.ts, packages/sf/README.md, packages/sf/config.example.yml, packages/sf/types/index.d.ts]
started: 2026-12-02 11:26
updated: 2026-12-02 11:34
branch: task/SF-0051-overlap-override
worktree: /root/.worktrees/SF-0051-overlap-override
base_sha: 46add90f9cf3e98a46840e15e85af2d75b8592ed
review_verdict: approved
reviewed_sha: 4f825635b76bebe3ff038e0c36b81f2361efb6c1
---

# Per-task and per-project overlap override

## Goal
A task or a project can switch overlap serialization off for itself, as `merge:` overrides the merge mode, so a task such as a repo-wide formatting pass neither holds the others nor is held by them.

## Details
`dispatcher.overlap` (`serialize` or `off`) is global today. Add an optional `overlap:` field, `serialize` or `off`, in a task's frontmatter and in `project.md`; the effective value is the task's, else its project's, else `dispatcher.overlap`.
- **Meaning of `off` on a task:** the task is never held because of another task's files, and its own footprint (declared `touches` plus what its branch changed) never holds another task. Dependencies and slots still apply. A task with `serialize` keeps today's behaviour toward every other task that has `serialize`.
- **Engine:** the hold check in the scheduling pass and the in-flight footprint list use the effective value per task, so an `off` task is neither checked nor listed. Reuse the way the effective merge mode is resolved (a small shared helper), and treat an unknown value like the global setting does.
- **Scout:** do not run a scout for an `off` task (it exists only to guess `touches`).
- **Sidebar and status:** the view shows `overlap off` in the row's info when it is set on the task or its project; `status` prints it next to the task. Add the effective value to the view row type.
- **Docs:** `packages/sf/README.md` (task and project fields, the overlap rules) and `config.example.yml`, with the reformatting-task example and the note that an `off` task's PR can conflict with the others and the conflict pass handles that.

## Acceptance criteria
- Tests cover: a task with `off` starting while an overlapping task is in flight; a `serialize` task not held by an `off` task; the project value applying to its tasks and a task value overriding it; the global `off` still working; an unknown value.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

## Log

- 2026-12-02 11:26 dispatcher started builder in /root/.worktrees/SF-0051-overlap-override
- 2026-12-02 11:45 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/19
- 2026-12-02 11:45 assumption: `view.ts` in touches is `view.mjs`; unknown overlap values serialize like the global setting; `overlap off` shown in the sidebar only when set on the task or project
- 2026-12-02 11:27 dispatcher started reviewer for 4f82563
- 2026-12-02 11:28 review approved (round 1), waiting for your merge
- 2026-12-02 11:28 PR https://github.com/assisrafael/agentic-software-factory/pull/19 labeled approved
- 2026-12-02 11:34 done: PR merged
- 2026-12-02 11:34 removed worktree /root/.worktrees/SF-0051-overlap-override

## Review

### Round 1 (2026-12-02 11:27) - approved
Checks: `pnpm typecheck`, `pnpm test` (80 pass, 0 fail) and `pnpm build:check` (dist matches the build) all pass. Acceptance criteria met; no out-of-scope changes.
- nit: `packages/sf/test/overlap.test.ts` has no test for the scout skip (`needsScout` returns false for an `off` task via task or project value). The code in `src/agents/scout.ts:23` is correct; a one-line assertion would pin it.
- nit: `packages/sf/src/dispatch.ts` (status) and `src/view.mjs` repeat the check `overlap off and set on task or project`; a tiny helper would avoid the duplication.
