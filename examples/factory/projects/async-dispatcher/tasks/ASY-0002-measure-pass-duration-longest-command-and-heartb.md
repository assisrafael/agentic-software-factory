---
status: done
repo: .
depends_on: [ASY-0001]
touches: [examples/factory/projects/async-dispatcher/measurements.md]
started: 2026-12-05 10:23
updated: 2026-12-05 10:29
branch: task/ASY-0002-measure-pass-duration-longest-command-and-heartb
base_sha: 9aa66c274654e28cab2ecb8c631a840006d0cb7f
pr: https://github.com/assisrafael/agentic-software-factory/pull/157
ci_seen: 873c672cd64e0cbdc6867a789eac6b9e40666a9b
ci_state: green
review_verdict: approved
reviewed_sha: f310f11e662802ca6d2cae860473546b74a9e453
done_via: merged_by_dispatcher
---

# Measure pass duration, longest command and heartbeat gaps

## Goal
Add the "Numbers" part to `measurements.md`, taken from the dispatcher log of the final loop.

## Details
Document only. From the dispatcher log (and metrics, if the engine records them) of a dispatcher running the code with FHD-0005, FHD-0026 and FHD-0032 merged, report: pass duration (median, p95, max), the longest single external command and which it was, and the longest time without a heartbeat. State the log window and how many passes it covers, and the commands used to extract the numbers so they can be repeated. If the log is too thin, say so and report what exists rather than inventing figures. Finish with a 5-line summary of where time goes and what can hang, tied to the Map.

## Acceptance criteria
- `measurements.md` has a "Numbers" section with pass duration, longest command and longest heartbeat gap.
- The log window, pass count and extraction commands are stated.
- A short summary links the numbers to Map rows.
- No file under `packages/` changed.

## Log

- 2026-12-05 10:23 dispatcher started builder in <worktree>
- 2026-12-05 10:24 decision: The dispatcher log records no pass duration, command timing or heartbeat history, so Numbers reports that gap plus what exists (window, failures, builder times) rather than invented figures; a timed dry-run was denied by permissions.
- 2026-12-05 10:24 dispatcher pushed task/ASY-0002-measure-pass-duration-longest-command-and-heartb and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/157
- 2026-12-05 10:26 dispatcher started reviewer for 873c672
- 2026-12-05 10:27 Doc-only, only measurements.md changed, nothing under packages/. Honest 'log too thin' result with window, pass-count bound, extraction commands and 5-line Map summary; code refs (lib.ts:337 run, dispatch.ts logging) check out.
- 2026-12-05 10:27 review approved (round 1), merging
- 2026-12-05 10:27 PR https://github.com/assisrafael/agentic-software-factory/pull/157 labeled approved
- 2026-12-05 10:27 merged main cleanly and pushed task/ASY-0002-measure-pass-duration-longest-command-and-heartb to PR https://github.com/assisrafael/agentic-software-factory/pull/157; packages/core/src/tasks/validate.ts, packages/sf/src/task-add.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:27 dispatcher started reviewer for f310f11
- 2026-12-05 10:27 Round 2 (tip f310f11 = merge of main). Net branch diff vs merge-base with origin/main is only measurements.md (+47); the packages/ files in the diff since 9aa66c2 came from the base side. Doc-only, no checks apply. Re-verified: 5 'pass failed', 0 timeout matches, dispatch.ts:594 and lib.ts:337 refs hold. Round 1 nit (live-log snapshot drift) still stands, non-blocking.
- 2026-12-05 10:27 review approved (round 1), merging
- 2026-12-05 10:27 PR https://github.com/assisrafael/agentic-software-factory/pull/157 labeled approved
- 2026-12-05 10:29 PR https://github.com/assisrafael/agentic-software-factory/pull/157 (approved) merged into main on GitHub
- 2026-12-05 10:29 done: PR merged by the dispatcher
- 2026-12-05 10:29 removed worktree <worktree>

## Result

Added a Numbers section to measurements.md. The log is too thin: pass duration, longest command and heartbeat gaps are not recorded, so the section says so and gives no figures for them. It states the window (2026-12-02 to 12-05, final loop from 12-05 03:49), that the pass count is not countable (at most about 390 from the 1 min poll), what the log does show (5 ENOMEM pass failures, 0 command timeouts, builder wall times), and the extraction commands. It ends with a 5-line summary tied to the Map and a note on what to record in milestone 2. Only measurements.md changed; nothing under packages/. No tests apply (doc only). A timed dry-run was denied by permissions and not run.

## Review

### Round 1 (2026-12-05 10:27) - reviewer run 9be6e0d2

- **nit** `examples/factory/projects/async-dispatcher/measurements.md:100` Log-derived figures are a live snapshot (log is still growing: now 23149 lines, 91 starts, builder median 87 243 ms vs 88 047 stated). State 'as of <time>' for the totals, or accept small drift; the 5 ENOMEM failures, 0 timeouts and 23 min max were reproduced.

**Verdict: approved** (873c672)

### Round 2 (2026-12-05 10:27) - reviewer run 3e0351cf

**Verdict: approved** (f310f11)
