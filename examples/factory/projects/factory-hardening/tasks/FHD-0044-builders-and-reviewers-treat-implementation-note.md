---
status: done
repo: .
depends_on: [FHD-0042]
touches: [packages/sf/rules/builder.md, packages/sf/rules/reviewer.md]
overlap: off
started: 2026-12-05 11:33
updated: 2026-12-05 11:51
branch: task/FHD-0044-builders-and-reviewers-treat-implementation-note
base_sha: f746a44b3e4d083900578fd1a4cdcb49e04c6132
pr: https://github.com/assisrafael/agentic-software-factory/pull/167
ci_state: green
review_verdict: approved
reviewed_sha: 22f321f0c5cf390b4ad4c7274a7641bc92e1fcd7
done_via: merged_by_dispatcher
---

# Builders and reviewers treat implementation notes as hints

## Goal
A builder may choose a different approach than the implementation notes suggest, and the reviewer checks the result and not the notes.

## Details
- When a builder does something other than the notes suggest, it records a decision in the task's Log saying why.
- A reviewer judges a task against its Goal, Details and Acceptance criteria. It never fails a task only for ignoring the notes.
- When the notes and the acceptance criteria disagree, the criteria win.

## Acceptance criteria
- The builder rules and the reviewer rules each state these points.
- The reviewer rules say what to do when the notes and the criteria disagree.

## Implementation notes
`rules/builder.md` and `rules/reviewer.md`. The decision line is the one `sf-builder decision` already writes.

## Log

- 2026-12-05 11:33 dispatcher started builder in <worktree>
- 2026-12-05 11:36 dispatcher pushed task/FHD-0044-builders-and-reviewers-treat-implementation-note and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/167
- 2026-12-05 11:47 dispatcher started reviewer for debd8af
- 2026-12-05 11:47 Docs-only diff, two rules files. Builder and reviewer rules each state the three points (hints, decision line on deviation, criteria win) and match common.md line 50. Nothing to reproduce; CI is green.
- 2026-12-05 11:48 review approved (round 1), merging
- 2026-12-05 11:48 PR https://github.com/assisrafael/agentic-software-factory/pull/167 labeled approved
- 2026-12-05 11:48 merged main cleanly and pushed task/FHD-0044-builders-and-reviewers-treat-implementation-note to PR https://github.com/assisrafael/agentic-software-factory/pull/167; packages/core/src/tasks/validate.ts, packages/sf/src/agents/planner.ts, packages/sf/src/planner-cli.ts, packages/sf/src/task-add.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 11:48 dispatcher started reviewer for 22f321f
- 2026-12-05 11:51 Round 2: tip is round-1 change plus a clean merge of main (#166, planner/task-add/validate src, dist, tests). The task's own diff is one rule line each in builder.md and reviewer.md; all three points are stated in both, and the reviewer rule covers notes vs criteria. pnpm typecheck, lint and test pass (638/638). git status clean.
- 2026-12-05 11:51 review approved (round 1), merging
- 2026-12-05 11:51 PR https://github.com/assisrafael/agentic-software-factory/pull/167 labeled approved
- 2026-12-05 11:51 PR https://github.com/assisrafael/agentic-software-factory/pull/167 (approved) merged into main on GitHub
- 2026-12-05 11:51 done: PR merged by the dispatcher
- 2026-12-05 11:51 removed worktree <worktree>

## Result

Added one rule each to rules/builder.md (notes are hints; log a decision when deviating; criteria win over notes) and rules/reviewer.md (judge against Goal/Details/criteria, never fail only for ignoring notes; missing decision line is at most a nit; criteria win when notes disagree). Docs-only change. I started pnpm test but it had not finished when I reported, so tests are unverified. I first edited the main checkout's copies by mistake, reverted them there and re-applied the change in the worktree.

## Review

### Round 1 (2026-12-05 11:47) - reviewer run 70f4fc6e

- **nit** `packages/sf/rules/reviewer.md:12` Reviewer rule reads "Judge the branch against ..., never fail a task only because ..." as a comma splice. Use a semicolon or ", and never fail ...". It does not block.

**Verdict: approved** (debd8af)

### Round 2 (2026-12-05 11:51) - reviewer run be7687ca

- **nit** `packages/sf/rules/reviewer.md:12` Comma splice persists from round 1: 'Judge the branch against Goal, Details and acceptance criteria, never fail a task ...'. Use a semicolon or ', and never'. Does not block.

**Verdict: approved** (22f321f)
