---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/46
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/merge.ts, packages/sf/src/feedback.ts, packages/sf/src/pass.ts, packages/sf/config.example.yml, packages/sf/README.md, packages/sf/test/, packages/sf/dist/, docs/GUARDRAILS.md]
started: 2026-12-03 02:17
updated: 2026-12-03 02:20
branch: task/SF-0053-do-not-merge-guard
base_sha: 237427487cec1a659ddf090d9224cb1f5d136cd9
ci_state: green
review_verdict: approved
reviewed_sha: 375872735155d0dcca8dab086f5aa2f556aac0de
rework_round: 2
rework_reason: review
---

# Do-not-merge guard on pull requests the factory will not merge

## Goal
A PR that the factory will not merge cannot be merged by accident on GitHub. SF-0026 was merged by hand while its task was `blocked`, because the PR looked like any other open PR.

## Details
Today the dispatcher only manages the positive `approved` label (`setApprovedLabel` in `src/lib.ts`). Add a hold state, applied by the dispatcher without any agent:

- **When it applies:** a task in `review`, `todo` (rework) or `blocked` with a `pr`, whose tip is not approved (`review_verdict` is not `approved` for the branch tip), or whose status is `blocked`.
- **What it does:** convert the PR to draft (`gh pr ready --undo`) and add the label `merge.pr_label_hold` (default `do-not-merge`, new key in `config.yml` and `config.example.yml`). When the tip is approved again, make the PR ready (`gh pr ready`) and remove the label.
- **Idempotent:** read the PR's `isDraft` and labels from the PR signals pass's existing `gh pr view` call (no new call per pass) and act only when the state differs.
- **Failures:** a failed `gh` call is logged in the task's Log and never blocks the task.
- **Docs:** add a section to `packages/sf/README.md` and update `docs/GUARDRAILS.md` (the gap about approval not being enforced).

## Acceptance criteria
- Tests with a fake `gh` cover: blocked task, task under rework, approved tip, and a second pass that changes nothing because the state is already right.
- A blocked task's PR is a draft with the hold label; approving the tip clears both.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check` pass; `dist/` is committed.

## Log
- 2026-12-03 02:25 Rework round 2: guard now looks for a repeated failure line only inside the ## Log section; test fixture uses ## Log/## Result/## Review.

- 2026-12-03 02:11 dispatcher started builder in <worktree>
- 2026-12-03 02:40 PR 46 opened. Assumptions: todo/blocked tasks with a PR get one extra `gh pr view` per pass (review tasks reuse the signals pass call); an approved tip is made ready even with git.draft_pr true; empty pr_label_hold = draft only.
- 2026-12-03 02:14 dispatcher started reviewer for 9e358f3
- 2026-12-03 02:15 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 02:15 dispatcher started builder in <worktree>
- 2026-12-03 02:25 rework round 1: a persistent gh failure is logged once (skips lines already in the trailing run of guard Log lines); test added; dist rebuilt. Nits left as is.
- 2026-12-03 02:16 dispatcher started reviewer for 0e40253
- 2026-12-03 02:17 review requested changes, sent back for rework round 2 of 2
- 2026-12-03 02:17 dispatcher started builder in <worktree>
- 2026-12-03 02:19 dispatcher started reviewer for 3758727
- 2026-12-03 02:19 review approved (round 3), waiting for your merge
- 2026-12-03 02:19 PR https://github.com/assisrafael/agentic-software-factory/pull/46 labeled approved
- 2026-12-03 02:20 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-03 02:20 done: PR merged
- 2026-12-03 02:20 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:14) - changes requested

Checks, run in the worktree at 9e358f3: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (171 pass, 0 fail) and `pnpm build:check` all pass; `dist/` is current. Acceptance criteria are covered: the four required tests exist (blocked, rework, approved tip, idempotent second pass), a blocked PR becomes a draft with the label, and approving the tip clears both. Docs (README section, GUARDRAILS gap 2) and the `merge.pr_label_hold` key (config.yml, config.example.yml, core defaults and type) are in.

- **must-fix** `packages/sf/src/merge.ts:393-403` (`guardPr`, with `guardIdle` at 406): a persistent `gh` failure writes a new Log line every pass. When a `gh` write keeps failing (for example `gh pr ready --undo` on a repo that does not support draft PRs, or a token without label rights), the PR never reaches the wanted state, so the next pass retries and calls `appendLog` again, roughly once a minute for as long as the task is `review`, `todo` or `blocked`. A blocked task stays blocked, so its Log grows without bound and buries real entries. The task asks that a failure is logged and never blocks; it should not flood the Log either. Log a given error once (skip when the same line is already the last guard line in the Log, or keep the last error in a field/in-memory map keyed by task and message), and add a test that two passes with a failing `gh` leave one Log line.
- **nit** `packages/sf/src/merge.ts:406-418` (`guardIdle`): every `todo`/`blocked` task with a PR costs one `gh pr view` per pass, forever for a parked blocked task. The task text said "no new call per pass"; it is a reasonable, documented assumption (README and task Log) since the signals pass does not read these tasks, so not blocking. Consider skipping tasks whose state was verified settled until the task file or tip changes.
- **nit** `packages/sf/test/guard.test.ts:107-108`: the `fail` file is written twice; one line is enough. Also untested: `pr_label_hold: ''` (draft only) and the approved-tip-with-`blocked`-status case is covered only through the blocked test, fine.
- **nit** Scope: `packages/core/src/config/{defaults,types}.ts`, `packages/sf/src/ci.ts` and `examples/factory/config.yml` are changed but not listed in the task's `touches`. All are needed for the new key and the extra `--json` fields, so I do not count it as out of scope; add them to `touches` if the file is edited again.

### Round 2 (2026-12-03 02:16) - changes requested

Checks, run in the worktree at 0e40253: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (171 pass, 0 fail) and `pnpm build:check` all pass; `dist/` is current. Round 2 only touches `guardPr` in `src/merge.ts` and `test/guard.test.ts`; the rest is as in round 1.

- **must-fix** `packages/sf/src/merge.ts:401-406` (`guardPr`): the "log a persistent failure once" fix does not work on real task files. It reads the *end of the file* (`readFileSync(...).trimEnd().split('\n').reverse()`) and treats the trailing run of guard lines as the Log. But `appendLog` inserts into the `## Log` section, which in the task format is followed by `## Result` and `## Review`, so the end of the file is never a guard line, `tail` stays empty and every pass logs again. The new test misses it because its fixture ends with `## Log` (`test/guard.test.ts:71`). Reproduced by running the test with the fixture `...## Log\n\n## Result\n\n## Review\n` (temporary copy, removed afterwards):
  ```
  AssertionError [ERR_ASSERTION]: each error logged once over two passes
    actual: 4,
    expected: 2,
  ```
  So a blocked task still gets a new Log line every pass for as long as `gh` fails. Fix: look only at the `## Log` section (from `\n## Log` to the next `\n## `), or keep the last error per task in memory; and make the test fixture realistic (`## Log`, `## Result`, `## Review`).
- **nit** `packages/sf/test/guard.test.ts`: the fixture should match the task format (see above); `pr_label_hold: ''` (draft only) is still untested.
- **nit** `packages/sf/src/merge.ts:406-418` (`guardIdle`): one `gh pr view` per pass for every `todo`/`blocked` task with a PR (documented assumption, unchanged from round 1).
- **nit** Scope: `packages/core/src/config/{defaults,types}.ts`, `packages/sf/src/ci.ts` and `examples/factory/config.yml` are still not in `touches`; they are needed for the change.

### Round 3 (2026-12-03 02:19) - approved

Checks, run in the worktree at 3758727: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (171 pass, 0 fail) and `pnpm build:check` all pass; `dist/` is current and `git status` is clean after the build. Round 3 changes only `guardPr` in `src/merge.ts` and the fixture in `test/guard.test.ts`.

- Round 2 must-fix resolved: `guardPr` now looks for the repeated failure line only inside the `## Log` section (from `## Log` to the next `## ` heading), and the test fixture is now the real task format (`## Log`, `## Result`, `## Review`). The test asserts two passes with a failing `gh` leave 2 guard lines (one per distinct error), not 4.
- All acceptance criteria hold: tests with a fake `gh` cover blocked, rework, approved tip and an idempotent second pass; a blocked PR becomes a draft with the hold label and approving clears both; docs, config key and committed `dist/` are in.
- **nit** `packages/sf/src/merge.ts` (`guardIdle`): one `gh pr view` per pass for each `todo`/`blocked` task with a PR (documented assumption, unchanged).
- **nit** `packages/sf/test/guard.test.ts`: `pr_label_hold: ''` (draft only) is still untested.
- **nit** Scope: `packages/core/src/config/{defaults,types}.ts`, `packages/sf/src/ci.ts` and `examples/factory/config.yml` are not in `touches`; they are needed for the change.
