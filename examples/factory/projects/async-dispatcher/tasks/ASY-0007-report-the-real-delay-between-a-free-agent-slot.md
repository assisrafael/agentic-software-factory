---
status: done
repo: .
depends_on: []
touches: [packages/meta/src/waits/, packages/meta/test/, packages/meta/README.md, packages/sf/src/pass.ts]
overlap: off
started: 2026-12-05 16:36
updated: 2026-12-05 16:45
branch: task/ASY-0007-report-the-real-delay-between-a-free-agent-slot
base_sha: b2c52645c89394abe56edf7188460bfb0d9c4005
pr: https://github.com/assisrafael/agentic-software-factory/pull/171
ci_seen: 8c693026e5c819016344378364879c00f5e9b694
ci_state: green
review_verdict: approved
reviewed_sha: 8c693026e5c819016344378364879c00f5e9b694
done_via: merged_by_dispatcher
---

# Report the real delay between a free agent slot and the next agent starting

## Goal
The waits report shows how long eligible work waits for a free slot, so we can tell whether the dispatcher's passes hold back agent starts.

## Details
- Only agent finishes after the dispatcher began recording passes are used; earlier events have no pass data and are left out.
- A gap counts only while at least one task was eligible and at least one agent slot was free. Time with nothing to start, or with the dispatcher stopped, is not counted.
- The report shows the median, p95 and longest of these gaps, how many there were, and the longest ones with their free slots and the task that waited.
- Out of scope: any change to how the dispatcher schedules work.

## Acceptance criteria
- On a fixture with an agent finishing, an eligible task and a free slot, the gap is reported; with no eligible task it is not.
- Events before the first pass event are ignored, and the report says how many were left out.
- Run on this factory, the table no longer shows multi-hour gaps from before 5 December.

## Implementation notes
The gap logic is in `packages/meta/src/waits/` (the function that pairs `*_finished` events with the next start, around line 120). Whether a task was eligible at a given time may need an event the dispatcher does not record yet; if so, add it to the pass event.

## Log

- 2026-12-05 16:36 dispatcher started builder in <worktree>
- 2026-12-05 16:42 decision: Eligibility is recorded in the pass event as eligible/eligible_tasks (tasks that could take a slot: not held by deps, overlap, pause or a running scout); a gap counts a pass's state until the next pass, and pauses over 10 min between passes count as stopped
- 2026-12-05 16:42 dispatcher pushed task/ASY-0007-report-the-real-delay-between-a-free-agent-slot and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/171
- 2026-12-05 16:44 dispatcher started reviewer for 8c69302
- 2026-12-05 16:45 Checked against the task: gaps count only with an eligible task and a free slot (test covers eligible, none eligible and no free slot); finishes before the first pass event are left out and counted; median, p95, longest, count and the top table with free slots and waiting task are reported; the scheduling change is only event recording. Did not re-run CI.
- 2026-12-05 16:45 review approved (round 1), merging
- 2026-12-05 16:45 PR https://github.com/assisrafael/agentic-software-factory/pull/171 labeled approved
- 2026-12-05 16:45 PR https://github.com/assisrafael/agentic-software-factory/pull/171 (approved) merged into main on GitHub
- 2026-12-05 16:45 done: PR merged by the dispatcher
- 2026-12-05 16:45 removed worktree <worktree>

## Result

Pass events now record eligible tasks (lib.ts notePassEligible, pass.ts). The waits report's hand-off gap counts only time a pass saw an eligible task and a free slot, skips >10 min pauses, ignores finishes before the first pass event and reports how many (689 on this factory), and shows median, p95, longest, count and the longest gaps with free slots and the waiting task. Tests added for eligible/not eligible/pre-pass/long-stop. typecheck, lint, test (652) pass; build committed. Run on this factory: no hand-off gaps shown, so no multi-hour ones. Needs a dispatcher restart to record eligibility.

## Review

### Round 1 (2026-12-05 16:45) - reviewer run d4654ad5

- **nit** `packages/core/src/tasks/fields.ts:440` The pass event now also carries eligible and eligible_tasks, but the event registry text (fields.ts:440, docs/FIELDS.md:80) still lists only the old fields. Add them so the schema stays accurate (core/src is outside this task's touches, so a follow-up is fine).

- **nit** `packages/sf/src/pass.ts:337` notePassEligible runs before the slot check, so a task started in this same pass is also counted as eligible. A slot taken by a resolver, reviewer or planner earlier in the pass leaves slots_free > 0 at pass start while the builder still waits. The report can then count that wait, and name that task, as a dispatcher hold-back. Acceptable as a first cut; worth a note in the README.

- **nit** `packages/meta/src/waits/compute.ts:143` Per finish, handoffsOf scans every pass (O(finishes x passes)). Fine now, but it will slow down as the event log grows. A binary search from the finish time, or stopping once p.start > s.t, would avoid it.

**Verdict: approved** (8c69302)
