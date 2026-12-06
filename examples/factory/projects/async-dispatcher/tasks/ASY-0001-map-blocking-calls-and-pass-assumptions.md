---
status: done
repo: .
depends_on: [FHD-0026-self-update-without-drain-skip-the-rebuild-when, FHD-0032-attention-ranking-folding-and-cheaper-polling-u6]
touches: [examples/factory/projects/async-dispatcher/measurements.md]
started: 2026-12-05 03:12
updated: 2026-12-05 10:04
branch: task/ASY-0001-map-blocking-calls-and-pass-assumptions
base_sha: b67be97eb3a2d729294ed2edfd102bc4b81f3e26
pr: https://github.com/assisrafael/agentic-software-factory/pull/149
ci_seen: e1f1ab067367e9b77af501c0ce910be69e504ab3
ci_state: green
review_verdict: approved
reviewed_sha: e1f1ab067367e9b77af501c0ce910be69e504ab3
done_via: merged_by_person
---

# Map blocking calls and pass assumptions

## Goal
Write the "Map" part of `projects/async-dispatcher/measurements.md`: where the dispatcher loop can block and what a pass assumes about nothing else running.

## Details
Document only; no engine code change. Read the final loop (FHD-0005, FHD-0026, FHD-0032 are merged). List every synchronous external call (`run`, `git`, `execFileSync`, `spawnSync` and similar) in `packages/sf/src/lib.ts`, `merge.ts` (about 30 call sites), `ci.ts`, `agents/resolver.ts`, `agents/provenance.ts`, `dispatch.ts` and `pass.ts`: file, function, command, whether it touches the network, and whether it has a timeout or can hang. Then list what in `pass.ts` and `merge.ts` relies on nothing else running during a pass (shared state, ordering, file writes, journal reads) and confirm or refute the guess in the project's Decisions. Keep it short: a table plus a bullet list.

## Acceptance criteria
- `measurements.md` has a "Map" section covering each listed file, one row per call site or per group of identical sites with a count.
- Each call is marked can-hang yes/no with a one-line reason.
- A list of pass-time assumptions names the code location of each.
- No file under `packages/` changed.

## Log

- 2026-12-05 03:12 dispatcher started builder in <worktree>
- 2026-12-05 03:14 decision: Verdict recorded in measurements.md (project.md is dispatcher-owned, so Decisions not edited): the guess 'a pass assumes nothing else runs' is confirmed for the dispatcher process (11 assumptions listed), refined: agents, people and GitHub are already treated as concurrent.
- 2026-12-05 03:14 assumption: Numbers (pass duration, longest command, heartbeat gap) are out of scope for this task; measurements.md holds only the Map.
- 2026-12-05 03:14 dispatcher pushed task/ASY-0001-map-blocking-calls-and-pass-assumptions and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/149
- 2026-12-05 03:16 dispatcher started reviewer for e1f1ab0
- 2026-12-05 03:16 review approved (round 1), held for your merge
- 2026-12-05 03:16 PR https://github.com/assisrafael/agentic-software-factory/pull/149 labeled approved
- 2026-12-05 10:04 done: PR merged
- 2026-12-05 10:04 removed worktree <worktree>

## Result

Added examples/factory/projects/async-dispatcher/measurements.md (only file changed; nothing under packages/). Map section: how run() blocks (execFileSync, timeout 120 s, 360 s for push/gh merge/gh run, heartbeat helper), a table of every sync call site in lib.ts, merge.ts (42 sites, 12 functions), ci.ts, resolver.ts, provenance.ts, dispatch.ts, pass.ts (plus repocmds, builder, selfupdate, human, doctor) with network and can-hang yes/no and a reason; 11 pass-time assumptions with code locations; verdict: the guess is confirmed for the dispatcher process, with agents/people/GitHub already treated as concurrent, plus the effect on options a/b/c. Checked by reading the code at b67be97; no code changed, so tests were not needed. Line numbers are as of that commit.

## Review

### Round 1 (2026-12-05 03:16) - reviewer run ff3eec04

- **nit** `examples/factory/projects/async-dispatcher/measurements.md:24` Line refs drift in places: finish() is at lib.ts:515 (doc says 508, also in assumption 10 as 508-550); the other refs I spot-checked (run 337, pushBranch 376, landPr 56, mergeApproved 575, commandTimeoutMs 272, withHeartbeat 317, merge.ts 42 direct sites) match.

- **nit** `examples/factory/projects/async-dispatcher/measurements.md:1` Task says 'keep it short: a table plus a bullet list'; the file is 82 lines with three tables and extra prose (How a call blocks, What the map says, Verdict). Acceptable as content is accurate, but could be trimmed.

- **info** Scope OK: only measurements.md added, nothing under packages/. Verdict on the project's Decisions guess is recorded in measurements.md because project.md is dispatcher-owned; acceptable under the task's rules. Timeouts verified in lib.ts (run, long for push, ci.ts run, merge.ts gh merge), repocmds 10x, selfupdate 5 min, doctor 20 s.

**Verdict: approved** (e1f1ab0)
