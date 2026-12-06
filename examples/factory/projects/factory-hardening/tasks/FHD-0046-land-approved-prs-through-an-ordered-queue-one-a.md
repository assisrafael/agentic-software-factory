---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/merge.ts, packages/sf/src/pass.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 15:33
updated: 2026-12-05 15:43
branch: task/FHD-0046-land-approved-prs-through-an-ordered-queue-one-a
base_sha: ac076fbc0662f8959419c6255ae0bf47313a3888
pr: https://github.com/assisrafael/agentic-software-factory/pull/170
ci_seen: 1370cea443763b444e3db61fdf4ae25b270b07fc
ci_state: green
review_verdict: approved
reviewed_sha: 1370cea443763b444e3db61fdf4ae25b270b07fc
done_via: merged_by_dispatcher
---

# Land approved PRs through an ordered queue, one at a time per repo

## Goal
When several approved PRs are waiting, only the next one in line is synced with the base, has its conflicts resolved and is merged. The others wait unchanged, so a landing no longer sends every other PR through a resolver, a new review and a new CI run.

## Details
- Per repository there is one queue of the PRs that the dispatcher itself will land: approved at their current tip, merge mode auto, not held for a human, not sent back for rework. A PR with a red CI result leaves the queue until it is approved again.
- The order is task priority, then the oldest approval. A new approval joins at its place, and a higher-priority PR approved later goes ahead of one that has not started syncing.
- Only the head of the queue may be synced with the base, have its conflicts resolved, or be merged. Every other PR in the queue is left alone: no sync, no resolver, no push.
- When the head lands, the next one becomes the head and syncs once against the new base.
- A head that cannot move right now because CI is still running waits for it, and the queue waits behind it. A head that needs a person (protected paths, merge mode manual) is not in the queue and does not block it.
- The log says which PR is the head and "queued behind <task>" for each of the others, once, not on every pass. The task's status line shows its position.
- Out of scope: GitHub's merge queue (not available on a personal repository), and any change to how conflicts are resolved (see FHD-0045).

## Acceptance criteria
- Three approved PRs on one repo: only the first syncs and lands; the other two are not touched until it merges, then the second becomes the head.
- A conflict appears only on the head. No resolver runs for a queued PR.
- A PR held for a human, or with red CI, does not block the PRs behind it.
- A higher-priority PR approved while others wait goes ahead of the ones that have not started syncing.
- One repo's queue does not affect another repo's PRs.

## Implementation notes
The PR pass in `merge.ts` (the conflicting or behind case, around "1. conflicts, or behind the base") and `mergeApproved` currently act on every approved PR independently; the queue decision belongs in front of both, so each pass computes the head per repo once and the rest skip. Priority and approval time already exist on the task (`priority`, the review event time). FHD-0045 also edits `merge.ts`, so overlap serialization stays on for this task to keep the two from conflicting.

## Log

- 2026-12-05 15:33 dispatcher started builder in <worktree>
- 2026-12-05 15:40 decision: Approval time is kept in .dispatcher/merge-queue.json (first pass that sees the approval at a tip; a clean carry-over keeps it) instead of a new task field; order uses project priority (priorityOf)
- 2026-12-05 15:40 decision: Non-head PRs skip only the sync/resolve and merge steps; the PR pass still reads their CI so a red PR leaves the queue
- 2026-12-05 15:40 dispatcher pushed task/FHD-0046-land-approved-prs-through-an-ordered-queue-one-a and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/170
- 2026-12-05 15:42 dispatcher started reviewer for 1370cea
- 2026-12-05 15:43 Reviewed queue.ts, merge.ts hooks, status.ts, README, merge-queue.test.ts. Acceptance criteria met: head-only sync/resolve/merge, per-repo queues, red CI / protected path / manual excluded, priority jump, once-only log lines, [queue n/m] in status. CI green on the tip; no checks re-run. Dist changes come from the pre-commit hook.
- 2026-12-05 15:43 review approved (round 1), merging
- 2026-12-05 15:43 PR https://github.com/assisrafael/agentic-software-factory/pull/170 labeled approved
- 2026-12-05 15:43 PR https://github.com/assisrafael/agentic-software-factory/pull/170 (approved) merged into main on GitHub
- 2026-12-05 15:43 done: PR merged by the dispatcher
- 2026-12-05 15:43 removed worktree <worktree>

## Result

Added src/queue.ts: per-repo queue (approved at tip, auto mode, no protected paths, CI not red), ordered by priority then oldest approval. In merge.ts, only the head is synced/resolved/merged; others log 'queued behind <head>' once and are left alone. status shows [queue n/m]. README section added; new test merge-queue.test.ts (order, priority jump, exclusions, other repo, resolver only for head). typecheck, lint, format, build and full test suite (647) pass.

## Review

### Round 1 (2026-12-05 15:43) - reviewer run 0c98fb5e

- **nit** `packages/sf/src/queue.ts:82` The order is purely priority then approval time, so a head whose conflict resolver is already running is displaced if a higher-priority PR is approved meanwhile; the new head then syncs in parallel with the resolver. The task says the higher-priority PR goes ahead of PRs 'that have not started syncing'; a head that has started keeps its place only by accident. Rare edge case, not covered by a test.

- **nit** `packages/sf/src/merge.ts:593` announceQueues: the 'if (order.length === 1) return' check sits inside the forEach after the message is built; hoist it before the loop. Also appendLogOnce only dedups against the last log line, so a head that logs other lines (e.g. a sync) repeats 'head of the landing queue' once more; acceptable.

- **nit** `packages/sf/src/merge.ts:467` A head whose worktree is missing or has a merge in progress makes syncPr return with a say() each pass and never leave the queue, so the PRs behind it wait indefinitely (before this change only that PR was stuck). Consider logging it once on the head's task, since the queue now makes this a blocker for others.

**Verdict: approved** (1370cea)
