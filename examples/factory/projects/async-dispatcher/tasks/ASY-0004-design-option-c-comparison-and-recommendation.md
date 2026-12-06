---
status: done
repo: .
depends_on: [ASY-0003]
touches: [examples/factory/projects/async-dispatcher/design.md]
started: 2026-12-05 10:47
updated: 2026-12-05 10:57
branch: task/ASY-0004-design-option-c-comparison-and-recommendation
base_sha: 9d69f5c93fc428f6b55c7ff0eecc0fa00f95e905
pr: https://github.com/assisrafael/agentic-software-factory/pull/161
ci_seen: 971d022acfa5f03a01cca9ca0f0ab563499b9fee
ci_state: green
review_verdict: approved
reviewed_sha: 81dbc8355bb8cdb4890c8df3495db817b0c893d2
done_via: merged_by_dispatcher
---

# Design option c, comparison and recommendation

## Goal
Finish `design.md`: option (c), a comparison and a recommendation for the human to decide on.

## Details
Document only. Option (c): an async pass with concurrent per-task work and a per-task lock; same four points as for (a) and (b), plus the lock design and what it means for `merge.ts` ordering. Add a comparison table of (a), (b), (c) against responsiveness (first), risk to task state, test strategy and effort, and a recommendation with its reasoning. Sketch the smallest first step of the recommended option and how its tests would show the loop answering a stop request and beating the heartbeat during a slow fake command (input for the later `## Change`). Do not edit `project.md`.

## Acceptance criteria
- `design.md` has option (c) with the same four points and the lock design.
- A comparison table covers all three options on the four criteria.
- A recommendation names one option and explains why under the responsiveness-first rule.
- A first-step sketch with its test idea is included.
- No file under `packages/` or `project.md` changed.

## Log

- 2026-12-05 10:47 dispatcher started builder in <worktree>
- 2026-12-05 10:48 decision: Recommend option (a): responsiveness-first rule favours lowest task-state risk and cheapest path to heartbeat+stop; (b) is the follow-up if timing data shows completions waiting hurts.
- 2026-12-05 10:48 dispatcher pushed task/ASY-0004-design-option-c-comparison-and-recommendation and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/161
- 2026-12-05 10:51 dispatcher started reviewer for 971d022
- 2026-12-05 10:51 Docs-only diff: design.md only; no packages/ or project.md change. All five acceptance criteria met: option (c) with changes, lock design, merge.ts ordering, risk, can-hang calls, tests, effort; three-way table on the four criteria; recommendation (a) with reasoning; first-step sketch with stop and heartbeat test ideas. Effort sums are consistent (8-12 + 6-10 = 14-22). CI green per the prompt.
- 2026-12-05 10:51 review approved (round 1), merging
- 2026-12-05 10:51 PR https://github.com/assisrafael/agentic-software-factory/pull/161 labeled approved
- 2026-12-05 10:51 merged main cleanly and pushed task/ASY-0004-design-option-c-comparison-and-recommendation to PR https://github.com/assisrafael/agentic-software-factory/pull/161; packages/core/src/config/defaults.ts, packages/core/src/config/load.ts, packages/core/src/config/types.ts, packages/meta/src/commands/quality.ts, packages/meta/src/overview/report.ts +3 more changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:51 dispatcher started reviewer for 81dbc83
- 2026-12-05 10:57 Round 2: design.md is byte-identical to the round-1 tip (971d022); 81dbc83 only merges main (packages/ changes come from base, not this branch: git diff origin/main...HEAD touches design.md only). typecheck, lint pass; tests 637/637 pass. Round-1 nits still stand, non-blocking.
- 2026-12-05 10:57 review approved (round 1), merging
- 2026-12-05 10:57 PR https://github.com/assisrafael/agentic-software-factory/pull/161 labeled approved
- 2026-12-05 10:57 PR https://github.com/assisrafael/agentic-software-factory/pull/161 (approved) merged into main on GitHub
- 2026-12-05 10:57 done: PR merged by the dispatcher
- 2026-12-05 10:57 removed worktree <worktree>

## Result

Extended design.md only: option (c) with Changes, lock design, merge.ts ordering (landing stays serial under a base mutex), risk, can-hang calls, tests, effort; a 3-way comparison table; recommendation (a) with reasoning; first-step sketch and test idea (slow fake git, stop file, heartbeat gap). No packages/ or project.md change (docs-only; no code checks apply).

## Review

### Round 1 (2026-12-05 10:51) - reviewer run 69d7b036

- **nit** `examples/factory/projects/async-dispatcher/design.md:190` The 'Smallest first step of (a)' says 'Step 1 only: ... no behaviour change', then adds 'Then the first behaviour step' (polled run() behind a flag). The tests in the next section (stop request, heartbeat gap) need that polled run(), not step 1. Name the first step as the polled run() with step 1's timing as its base, or say plainly that the tests belong to the second step.

- **nit** `examples/factory/projects/async-dispatcher/design.md:195` The stop test uses a generic fake 'git' sleeping 5 s and expects exit in under about 1.5 s. The (a) section says merge, worktree add and setup commands are not killed on stop. State which subcommand the fake stubs (for example fetch), or the test can hit a no-kill call and fail by design. Also the flag is 'default off' here but 'default on after tests' in the Changes list: say it starts off and flips later.

- **nit** `examples/factory/projects/async-dispatcher/design.md:150` Lock design: 'a unit that cannot take its lock is skipped, not queued', but agent completions 'take the same lock, so a completion is applied between units'. A skipped completion waits for the next pass, which undercuts the 'completions served during a pass' claim in the comparison table for (c). State that completions queue for the lock (the only case that waits).

**Verdict: approved** (971d022)

### Round 2 (2026-12-05 10:57) - reviewer run 416c3ff4

**Verdict: approved** (81dbc83)
