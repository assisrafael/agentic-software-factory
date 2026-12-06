---
status: done
repo: .
depends_on: [ASY-0002]
touches: [examples/factory/projects/async-dispatcher/design.md]
started: 2026-12-05 10:41
updated: 2026-12-05 10:47
branch: task/ASY-0003-design-options-a-and-b
base_sha: 00ab4c7fb9d2a3a7b925dd08ac2df818de11f5b2
pr: https://github.com/assisrafael/agentic-software-factory/pull/160
ci_seen: 97423d4bb0bb454f775ad2bb9b1917a9ab05d9ec
ci_state: green
review_verdict: approved
reviewed_sha: 00c17224044b27cfa5e1267c6efcecae2c7d72cd
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Design options a and b

## Goal
Start `projects/async-dispatcher/design.md` with options (a) and (b), grounded in the measurements.

## Details
Document only. Option (a): keep the synchronous pass and run every external command through `spawn` with a short poll that beats the heartbeat and honors the stop file. Option (b): an async pass, one task at a time, with `await` for external calls and no concurrency between tasks. For each: what changes (files, functions, order of work), the risk to task state (double handling, half-written files), the test strategy (including a slow fake command, stop request, heartbeat), the effort, and what it does for the Map's can-hang calls. Responsiveness wins over throughput when options conflict (approved Decision). Non-goals apply: no change to task file format, journal protocol or agent CLIs.

## Acceptance criteria
- `design.md` has sections for options (a) and (b), each with: changes, risk to task state, test strategy, effort.
- Each option cites the Map and Numbers it relies on.
- No file under `packages/` changed.

## Log

- 2026-12-05 10:38 dispatcher started builder in <worktree>
- 2026-12-05 10:39 decision: design.md also lists a common seam/timing step, since Numbers found no pass/command/heartbeat timing recorded; claims rest on the Map's bounds, not measured times
- 2026-12-05 10:39 dispatcher pushed task/ASY-0003-design-options-a-and-b and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/160
- 2026-12-05 10:41 dispatcher started reviewer for 97423d4
- 2026-12-05 10:41 Document-only change; only design.md added, no packages/ files, no mode changes. Checks not re-run (CI green). Option (b) and the side-by-side table are otherwise consistent with the Map and A1-A11.
- 2026-12-05 10:41 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 10:41 dispatcher started builder in <worktree>
- 2026-12-05 10:42 decision: Option (a) polls via temp files (stdout/stderr/stdin) and a status file written by an sh wrapper; no event-loop events needed. Effort raised to medium (4-6 tasks, ~400-500 lines).
- 2026-12-05 10:45 dispatcher started reviewer for 9eb777b
- 2026-12-05 10:45 Round 2: both round-1 findings resolved. Option (a) now uses temp-file stdio plus a status file, which works in a synchronous loop (spawn starts the child without the event loop). Effort and the table are updated. Option (b) now orders conversion of the 'Also synchronous' sites before the helper is removed. Claims checked against measurements.md (42 sites, A11, 'Also synchronous', the verdict on (a)). Only design.md changed (mode 644), no packages/ files. CI green, checks not re-run.
- 2026-12-05 10:45 review approved (round 2), merging
- 2026-12-05 10:45 PR https://github.com/assisrafael/agentic-software-factory/pull/160 labeled approved
- 2026-12-05 10:46 merged main cleanly and pushed task/ASY-0003-design-options-a-and-b to PR https://github.com/assisrafael/agentic-software-factory/pull/160; packages/core/src/tasks/validate.ts, packages/sf/src/task-add.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:46 dispatcher started reviewer for 00c1722
- 2026-12-05 10:46 Round 3: tip 00c1722 is 9eb777b plus a clean merge of main (ee61ad6). Against the merged base only design.md differs (121 lines, mode 644); the packages/ changes in the 00ab4c7 diff come from main, not this branch. design.md is unchanged since the round 2 approval. Checks not re-run (document only).
- 2026-12-05 10:46 review approved (round 2), merging
- 2026-12-05 10:46 PR https://github.com/assisrafael/agentic-software-factory/pull/160 labeled approved
- 2026-12-05 10:47 PR https://github.com/assisrafael/agentic-software-factory/pull/160 (approved) merged into main on GitHub
- 2026-12-05 10:47 done: PR merged by the dispatcher
- 2026-12-05 10:47 removed worktree <worktree>

## Result

Rework round 1: fixed the must-fix in design.md. Option (a)'s sync poll now works without the event loop: child detached via sh wrapper, stdio redirected to temp files, exit code read from a status file, process-group kill, zombie reaped later. Changes, tests, effort (medium, 4-6 tasks) and the comparison table are updated. Nits fixed: line refs replaced by function/file names, and option (b) now says the 'Also synchronous' sites must be converted before the helper process goes. Document only, so no tests were run.

## Review

### Round 1 (2026-12-05 10:41) - reviewer run 5663f2ba

- **must-fix** `examples/factory/projects/async-dispatcher/design.md:28` Option (a)'s core mechanism does not work as written. It says `run()` becomes `spawn` plus a loop that "drains the child's output" and sleeps with `Atomics.wait`, while call sites keep returning strings. A child's stdout/stderr 'data' events and its 'exit' event (`exitCode`, 'close') are delivered by the event loop. A synchronous loop blocked in `Atomics.wait` never runs the event loop, so it cannot collect output, see the child exit, or reap it. It can only `kill`, or `kill(pid, 0)` for a zombie. A design that needs one of these must say which: (1) redirect stdio to temp files or fds and poll them with `fs.readSync`/`statSync` plus `process.kill(pid, 0)`; (2) run the poller in a worker thread or a helper process (which is today's A11 workaround again); or (3) drop "spawn" for a blocking wrapper. The Changes, Test strategy (the "returns its output" and `maxBuffer` cases) and Effort ("about 300 lines") of (a) all rest on this. As the task's acceptance criteria require each option's changes and effort to be sound, the feasibility of the sync-poll mechanism has to be stated and its cost reflected in the effort and in the comparison table. Option (a) is the basis of ASY-0004/0005.

- **nit** `examples/factory/projects/async-dispatcher/design.md:7` Line references do not match this tree: for guardedPass (it is imported from , called at ) and for the stop-file read (the Map cites 595 too, but line 595-600 here is the try/stop branch after the pass). Cite function names or re-check lines.

- **nit** `examples/factory/projects/async-dispatcher/design.md:80` Option (b) says the watcher can answer sidebar/status queries and beat the heartbeat 'with no helper process', but a watcher timer cannot fire while a not-yet-converted synchronous call (the Map's 'Also synchronous' sites: repocmds, human, selfupdate) blocks. State that those sites must be converted before the helper process can go, in the order of work.

**Verdict: changes_requested** (97423d4)

### Round 2 (2026-12-05 10:45) - reviewer run 047a425c

- **nit** `examples/factory/projects/async-dispatcher/design.md:28` Option (a) reads the exit code from a status file written by 'echo $? > "$STATUS"'. A poll can see the file between creation and the write (empty content). Say the wrapper writes to a temp name and renames (mv) it, or the poll treats an empty file as not finished. The spike task should check this.

- **nit** `examples/factory/projects/async-dispatcher/design.md:18` 'Common to both' says the in-flight child is killed on stop, while option (a) Risk says merge/worktree add/setup commands are never killed on stop. The safe-point bullet reconciles it only implicitly; say in the common cancel-signal bullet that the kill applies to idempotent commands only.

**Verdict: approved** (9eb777b)

### Round 3 (2026-12-05 10:46) - reviewer run c9e219ce

**Verdict: approved** (00c1722)
