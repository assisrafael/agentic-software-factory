---
status: done
assignee: human
depends_on: [ASY-0004, ASY-0006]
done_via: done_by_hand
updated: 2026-12-05 16:43
---

# Decide the option and record it under Decisions

## Goal
Choose the dispatcher approach and record it in `project.md`.

## Where the discussion stands (2026-12-05)
The decision is postponed on purpose, until ASY-0006 has produced measurements. What was concluded after reading `design.md`:
- **Option (a)** (poll inside a synchronous pass) makes the pass interruptible, not shorter: it gives no throughput. The design recommended it under the rule "responsiveness first", but throughput matters to the owner, so it is not settled.
- **The owner's impression** is that a slow command on one task (for example a `gh pr merge`, up to 360 s) makes every other task wait, because a pass is one synchronous sequence. This is plausible from the code and not yet measured: no pass duration, longest command or heartbeat gap is recorded today.
- **Queues by kind of work** (the owner's idea, better than per-task locks): ordered queues for work whose order is the policy, such as landing PRs in priority order, with conflict resolution tied to the same order so CI minutes are not wasted on a sync that an earlier landing invalidates; and free-running per-task work (status updates, commits, pushes, CI reads) that needs no order between tasks. It needs the async conversion first. Cautions: task-file writes stay synchronous and single-writer, and the lanes share the main checkout, `origin` and memory, so each needs a cap.
- **What may limit throughput instead:** queue time (mean 77 min against a median of 7) comes mostly from overlap holds (`packages/sf/README.md` and `packages/sf/test/`: 1,501 of 4,667 hold lines) and from agent slots on a small box (2 GB; ENOMEM has failed passes), not from pass length. ASY-0006 measures the idle gap between an agent finishing and the next one starting, with the free slots at that time, to tell the cases apart.
- **To decide, once the report exists:** pick option (a), (b), (c) or the queue design above, record it under `## Decisions` in `project.md`, and plan the next step with `/sf:project:plan ASY`.

## Details
1. Read `examples/factory/projects/async-dispatcher/design.md` (and `measurements.md`).
2. Pick option (a), (b) or (c), or a variation, and add the decision with its reason under `## Decisions` in `project.md`.
3. Run `/sf:project:plan ASY` to plan milestone 3 as a `## Change`.
4. Close this task with `/sf:task:done`.

## Acceptance criteria
- `project.md` `## Decisions` records the chosen option and why.
- Milestone 3 can be planned from it.

## Log

- 2026-12-05 16:43 done by the human
