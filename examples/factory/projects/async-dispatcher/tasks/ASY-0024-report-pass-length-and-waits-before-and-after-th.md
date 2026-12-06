---
status: done
depends_on: [ASY-0023-run-heavy-local-commands-on-their-own-lane, ASY-0007-report-the-real-delay-between-a-free-agent-slot]
touches: [examples/factory/projects/async-dispatcher/lanes-results.md]
started: 2026-12-06 12:07
updated: 2026-12-06 12:08
done_via: delivered
---

# Report: pass length and waits before and after the lanes

## Goal
A short written result shows whether the pass is now independent of the number of tasks and projects, and whether the cap defaults are right, using the waits report.

## Details
Compare pass length, longest command, time without a heartbeat and the gap between a free agent slot and the next start, before the conversion (earlier measurements) and after, for the same kind of load. Recommend caps if the defaults are wrong for this machine. A writing task: no engine change.

## Acceptance criteria
- A document in this project's folder lists before and after numbers for the four measures and how they were taken.
- It states whether pass length still grows with the number of tasks and projects.
- It states the recommended cap values and why, or that the defaults stand.

## Implementation notes
Use the waits report from ASY-0006 and ASY-0007 on the dispatcher log; write projects/async-dispatcher/lanes-results.md.

## Log

- 2026-12-06 12:07 dispatcher started builder
- 2026-12-06 12:08 decision: Writing lanes-results.md in the project folder was denied by permissions; the report is delivered as the result summary (no repo task)

## Result

Windows (UTC, from events.jsonl pass/cmd events + meta waits report): Before = sync, 12-05 15:11..12-06 03:17 (702 passes); Async = no lanes, 06:27..11:55 (84); Lanes = network lane cap 4 live, 11:55..12:07 (13 passes only; heavy lane #231 merged 12:06, not yet restarted onto).
Before / async / lanes:
- Pass median 2.9/3.2/2.3 s; p95 17.7/16.5/11.8 s; max 272/84.8/17.8 s.
- Longest command 249 s (gh pr view) / 7.9 s / 3.5 s. That stall made every task wait ~260 s; gone since.
- Longest in-process heartbeat gap 74/66.6/10.3 s (66.6 s is one post-restart pass, not a command).
- Free slot to next start (waits report, whole log, mostly sync): median 12.2, p95 20.5, longest 25.1 s; 18.1 s at 11:20 in the async window; none recorded in the lanes window. Set by poll interval, not lanes.
Pass length vs tasks with a PR (median): before 0:1.4 s, 2:2.1, 4:3.8, 6:7.4, 8:15.2, 9:17.4 s, so about 1-2 s per task. Async without lanes follows the same curve. Lanes window had at most 4 tasks per pass (median 2.3 s), so independence from task count is NOT proven. Re-measure on passes with 6+ tasks after a restart onto #231.
Caps: defaults stand, network 4, heavy 1. No pass queued behind the cap; the dominant calls are light (gh pr view p95 1.1 s); heavy stays 1 because of the 12-04 ENOMEM failures. Raise network to 8 only if the median pass with 6+ tasks stays above ~8 s with capacity free.
Note: writing projects/async-dispatcher/lanes-results.md was denied by permissions, so this summary is the deliverable.
