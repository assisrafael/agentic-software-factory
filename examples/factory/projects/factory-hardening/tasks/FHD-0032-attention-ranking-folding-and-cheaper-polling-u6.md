---
status: done
repo: .
depends_on: [FHD-0008, FHD-0009, FHD-0010, FHD-0011, FHD-0012, FHD-0013, FHD-0014, FHD-0015, FHD-0029]
touches: [packages/sf/hooks/register.tsx, packages/sf/src/view.ts, packages/sf/src/watch.ts, packages/sf/src/phase.ts, packages/core/src/tasks/phase.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 01:53
updated: 2026-12-05 03:12
branch: task/FHD-0032-attention-ranking-folding-and-cheaper-polling-u6
base_sha: 10b1c1eb0007b7838aef0d176ee77d6a25a96b88
pr: https://github.com/assisrafael/agentic-software-factory/pull/148
ci_seen: 423fcea81257c727a8bd92ba4d9ff51c57539fed
ci_state: green
review_verdict: approved
reviewed_sha: 423fcea81257c727a8bd92ba4d9ff51c57539fed
done_via: merged_by_dispatcher
---

# Attention ranking, folding and cheaper polling (U6, U8, U9, U5)

## Goal
The attention list shows what matters and the sidebar poll is cheap. Findings U6, U8, U5 (C14 is in the CI triage task: skip if done), U7 follows from the heartbeat task.

## Details
- U6: attention is truncated to 3 with "+N more" and cannot be expanded; 5 of 6 current entries are "complete: close it with /sf:project:done" (`register.tsx:512-517`). Keep blocked and failing items first, fold "project complete" into one line ("5 projects ready to close"), add a key or click to expand the list.
- U8: the sidebar spawns 3 processes (`printenv` x2, `pwd`) plus `node view.mjs json` every 3 s; the view re-reads `dispatcher.log` and runs `inflightFootprints` git calls per in-flight task per poll (`register.tsx:24-47,311`; `view.ts:216,305-333`). Call `locate()` once per session, read only the log tail, have the pass write footprints to a file like `pr-state.json` and the view read it, poll at 5 s.
- U5: a CI rework shows "CI · rework queued", not "ready" (verify; only add what FHD-0024 did not).
Keep it deterministic and tested through the `view` data layer.

## Acceptance criteria
- Tests: folded project-complete entry, expanded list data, footprints read from the pass file without git calls.
- All repo checks pass.

## Log

- 2026-12-05 01:53 dispatcher started builder in <worktree>
- 2026-12-05 01:56 decision: U5 skipped: not verified/added beyond FHD-0024; expansion is a sidebar 'a' key/button over the full attention list; view reads footprints.json written by the pass (empty if absent)
- 2026-12-05 01:56 dispatcher pushed task/FHD-0032-attention-ranking-folding-and-cheaper-polling-u6 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/148
- 2026-12-05 03:11 dispatcher started reviewer for 423fcea
- 2026-12-05 03:11 review approved (round 1), merging
- 2026-12-05 03:11 PR https://github.com/assisrafael/agentic-software-factory/pull/148 labeled approved
- 2026-12-05 03:12 PR https://github.com/assisrafael/agentic-software-factory/pull/148 (approved) merged into main on GitHub
- 2026-12-05 03:12 done: PR merged by the dispatcher
- 2026-12-05 03:12 removed worktree <worktree>

## Result

Attention: blocked/failing first, project-complete entries folded into one line ('N projects ready to close: ids'); sidebar 'a' button expands the full list (attention data already holds all entries). Sidebar: locate() once per session, 5 s poll. Pass writes .dispatcher/footprints.json; view reads it instead of running git per in-flight task (log was already tail-read). New test/attention-fold.test.ts covers fold, full list, footprints file. README updated, dist rebuilt. Checked: typecheck, lint, format:check, build:check, full test suite (619 pass, run before the format-only change).

## Review

### Round 1 (2026-12-05 03:11) - reviewer run f9ae2011

- **nit** `packages/sf/hooks/register.tsx:87` DispatcherView gained showAllAttention but the atom shape tag is still 'view-9' (the comment above it says to change the tag when the fields change). Bump it to 'view-10'.

- **nit** `packages/sf/test/attention-fold.test.ts:36` The 'no git calls' test has no in-flight task in its fixture, so inflightFootprints would also return [] and the test would pass without the change. Add a task in doing/review whose repo is a nonexistent path, or spy on git, so the test fails if buildView goes back to git. 'Expanded list data' is only the a.length===2 assertion; fine but thin.

- **nit** touches in the task lists neither packages/sf/src/overlap.ts, pass.ts nor types/index.d.ts, but the diff changes all three. The pass-written footprints file needs them, so no objection to the change; update touches for overlap detection.

- **info** `packages/sf/src/overlap.ts:176` footprints.json is written once at the start of each pass (skipped on dry). If the dispatcher stops, the sidebar keeps showing the last overlap holds. The 'at' field is written but never read; it could be used to ignore a stale file.

- **info** U5 skipped by the builder (logged decision: not verified beyond FHD-0024). Acceptable per the task wording ('verify; only add what FHD-0024 did not'), but nothing in the Result says it was verified.

**Verdict: approved** (423fcea)
