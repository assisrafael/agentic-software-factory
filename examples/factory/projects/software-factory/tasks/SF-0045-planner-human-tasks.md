---
status: done
repo: .
depends_on: [SF-0009, SF-0042]
touches: [packages/sf/src/agents/planner.mjs, packages/sf/src/agents/planner.ts]
started: 2026-12-02 16:42
updated: 2026-12-02 17:35
pr: https://github.com/assisrafael/agentic-software-factory/pull/24
branch: task/SF-0045-planner-human-tasks
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 0af1c400bb89cf9ab4e6b3fc279f27d1a0f10164
---

# Planner writes human tasks for what agents cannot do

## Goal
The planner turns every step an agent cannot perform into a human task placed before the work that needs it.

## Details
Add to the planner prompt: steps that need a person (repository or organization settings, enabling a service such as GitHub Pages, secrets and tokens or their permissions, DNS, accounts, approvals) become tasks with `assignee: human`, a clear numbered instruction list in Details, and, when it can be tested from a shell, a `check:` command that exits 0 once the step is done (for example `gh api repos/<owner>/<repo>/pages`). Tasks that depend on the step list it in `depends_on`. The planner must not invent human steps that the plan does not require, and must not give a human task a `repo`. This is a deliberate change of planner behavior (milestone 10 of the plan).

## Acceptance criteria
- A test of the prompt builder shows the human-task rule, the `assignee: human` format and the `check:` example in the prompt.
- No other part of the prompt changes.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

## Log

- 2026-12-02 16:42 dispatcher started builder in <worktree>
- 2026-12-02 17:00 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/24
- 2026-12-02 17:00 assumption: rule added under "Rules for good tasks"; check: is a frontmatter field
- 2026-12-02 16:42 dispatcher started reviewer for 64f4db7
- 2026-12-02 16:43 review approved (round 1), waiting for your merge
- 2026-12-02 16:43 PR https://github.com/assisrafael/agentic-software-factory/pull/24 labeled approved
- 2026-12-02 17:29 resolve requested by hand: merged origin/main cleanly into the branch (0af1c40); the new tip gets a new review
- 2026-12-02 17:29 pushed task/SF-0045-planner-human-tasks; the approved label is off until the new tip is approved
- 2026-12-02 17:31 dispatcher started reviewer for 0af1c40
- 2026-12-02 17:31 review approved (round 1), waiting for your merge
- 2026-12-02 17:31 PR https://github.com/assisrafael/agentic-software-factory/pull/24 labeled approved
- 2026-12-02 17:35 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 17:35 done: PR merged
- 2026-12-02 17:35 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 16:42) - approved
- Checks: `pnpm typecheck`, `pnpm test` (97 pass, 0 fail) and `pnpm build` pass; rebuild leaves `dist/` unchanged, so it is committed and current.
- Criteria met: one rule line added in `packages/sf/src/agents/planner.ts:63` covering assignee: human, numbered Details, `check:` example, `depends_on`, no invented steps, no `repo`. The new test in `packages/sf/test/planner.test.ts` asserts each of these. No other prompt line changed.
- nit: `packages/sf/src/agents/planner.ts:63` - the rule sits inside "Rules for good tasks" while the "Never write `status: done`..." line follows; fine, but the task's `touches` lists `planner.mjs`/`planner.ts` under agents/ while the generated output lives in `dist/` (dispatch.mjs, planner.mjs); harmless.

### Round 1 (2026-12-02 17:31) - approved
- Checks at 0af1c40: `pnpm typecheck` ok; `pnpm test` 116 pass, 0 fail; `pnpm build` leaves `git status` clean (dist current); `pnpm lint` and `pnpm format:check` ok.
- Criteria met: the task's own change (since 64f4db7) is one rule line at `packages/sf/src/agents/planner.ts:91` (assignee: human, numbered Details, `check:` example, `depends_on`, no invented steps, no `repo`), a 12-line test in `packages/sf/test/planner.test.ts`, and the matching `dist/` output. No other prompt line changed by this task. The merge of origin/main (0af1c40) brought only main's changes.
- nit: the large diff against base_sha is the merged origin/main (TS migration, human tasks engine), not this task's work.
