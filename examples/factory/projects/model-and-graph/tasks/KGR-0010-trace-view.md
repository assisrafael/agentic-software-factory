---
status: done
repo: .
depends_on: [KGR-0007, KGR-0009]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/trace.ts, packages/sf/src/view.ts, packages/sf/test/]
started: 2026-12-04 04:22
updated: 2026-12-04 04:29
branch: task/KGR-0010-trace-view
base_sha: 2077194e93cdeedccd49bcc8e23d858104e8e9f6
pr: https://github.com/assisrafael/agentic-software-factory/pull/112
ci_state: green
review_verdict: approved
reviewed_sha: fa6c7aa28154176c02ce665f821fa47a94940ed5
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# `dispatch trace <task>` assembles the chain from requirement to merge

## Goal
Guardrails gap 9: traceability from the goal and acceptance criteria to the PR, the reviews and the merge.

## Details
Print for a task: project and goal, acceptance criteria, repo and branch, PR URL, CI state and rounds, each review round (source, verdict, must-fix count), commits (with their `Factory-Task` trailers when present), the merge commit, the models used and the tokens per run (from `events.jsonl`), and the people who acted (project approval, hand merges, `task done`). Use the graph and the review parser. `--json` for tools; the sidebar overlay gets a "Trace" section from the same data.

## Acceptance criteria
- Tests on a fixture task with all parts; a task with a missing part prints what is known and says what is missing.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 04:15 dispatcher started builder in <worktree>
- 2026-12-04 04:18 assumption: Commits from git log base_sha..branch (fallback origin/branch); merge commit and merger from gh pr view, best effort. Project approval read from project.md history (no names recorded). Sidebar gets trace via view task.
- 2026-12-04 04:20 dispatcher started reviewer for d2a50bd
- 2026-12-04 04:22 Checks run on tip d2a50bd: pnpm lint, format:check, typecheck, test (486 pass), build:check, smoke all pass; git status clean. CLI/README/dist parts of the task are fine; the blocking items are the missing sidebar section, the sync gh call in the view path and the merge-attribution bug.
- 2026-12-04 04:22 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 04:22 dispatcher started builder in <worktree>
- 2026-12-04 04:26 assumption: Trace section is lazy: a 'view trace <task>' command, fetched when the sidebar's Trace button is pressed; taskDetail no longer carries trace.
- 2026-12-04 04:27 dispatcher started reviewer for fa6c7aa
- 2026-12-04 04:29 Round 2 on fa6c7aa: all three round-1 must-fix items resolved (lazy Trace section in sidebar via view trace, taskDetail has no git/gh call, merge credited only for done_via merged_by_person with a dispatcher-merge test). pnpm lint, format:check, typecheck, test (489 pass), build:check and smoke all pass; git status clean.
- 2026-12-04 04:29 review approved (round 2), waiting for your merge
- 2026-12-04 04:29 PR https://github.com/assisrafael/agentic-software-factory/pull/112 labeled approved
- 2026-12-04 04:29 PR https://github.com/assisrafael/agentic-software-factory/pull/112 (approved) merged into main on GitHub
- 2026-12-04 04:29 done: PR merged by the dispatcher
- 2026-12-04 04:29 removed worktree <worktree>

## Result

Rework round 1: sidebar overlay gets a collapsible Trace section (types + register.tsx), loaded on demand via new 'view trace <task>' so taskDetail no longer runs git/gh; people list only credits a merge when done_via is merged_by_person; approval entry shows the matched dated history line. Added tests (dispatcher-merged, approval line, taskDetail has no trace, traceText). typecheck, lint, 489 tests pass.

## Review

### Round 1 (2026-12-04 04:22) - reviewer run 27904493

- **must-fix** `packages/sf/hooks/register.tsx` The task Details require 'the sidebar overlay gets a "Trace" section from the same data'. The diff only adds a `trace` field to the `view task` JSON (src/view.ts); nothing renders it. grep -i trace in hooks/register.tsx and types/index.d.ts finds nothing, so no sidebar user sees a Trace section (the task overlay still ends at the checkFailing line, register.tsx:340). Render the section in the overlay and type `trace` in types/index.d.ts, or get the scope change agreed.

- **must-fix** `packages/sf/src/view.ts:499` taskDetail() now calls traceOf() on every task detail request. traceOf runs `git log` and a synchronous `gh pr view` (network; execFileSync, timeout up to dispatcher.command_timeout_seconds = 120 s). A slow or hung gh blocks the sidebar's detail call (and any other taskDetail user) for every task with a PR, and the result is thrown away on every refresh. Compute it lazily (only when the Trace section is opened) or cache it, or skip the gh call in the view path and use only local data.

- **must-fix** `packages/sf/src/trace.ts:240` People list misattributes merges: `if (str('done_via') === 'merged_by_person' || merge?.by)` adds 'PR merged by <login> on GitHub' whenever gh reports mergedBy, including PRs the dispatcher itself merged (done_via merged_by_dispatcher; `gh pr merge` records the token owner as mergedBy). Such a trace claims a person acted when the factory merged it. Use done_via only: merged_by_person -> person (login from gh as detail), anything else -> no person entry. Add a test for the merged_by_dispatcher case (the fixture only has merged_by_person).

- **nit** `packages/sf/src/trace.ts:232` Project approval is detected by `/^- .*(status: planning|change approved)/m` on the whole project.md history. It is project-wide (not tied to this task) and a later 'change approved' for another change also matches; there is no timestamp in the entry shown. Better to show the history line (with date) it matched, so the trace states when.

- **nit** `packages/sf/test/view-detail.test.ts` No test covers the new `trace` field of taskDetail (or that a throwing traceOf leaves it absent). Also the silent `catch {}` in view.ts hides trace errors; fine for an optional section, but a test would pin it.

**Verdict: changes_requested** (d2a50bd)

### Round 2 (2026-12-04 04:29) - reviewer run cf10c7aa

- **nit** `packages/sf/README.md:54` Trace bullet is stale after rework: it says the sidebar gets the same data "as `trace` in `view task`", but taskDetail no longer carries trace; the sidebar loads it on demand through `view trace <task>` (src/view.ts traceText, hooks/register.tsx loadTrace). Update the sentence.

- **nit** `packages/sf/src/trace.ts:237` The approval line is still project-wide: the first history line matching `status: planning|change approved` is credited to every task of the project, not tied to this task. Now dated, so acceptable; consider wording it "project approved" with the date only.

**Verdict: approved** (fa6c7aa)
