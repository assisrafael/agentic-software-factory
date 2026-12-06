---
status: done
repo: .
depends_on: [FHD-0008, FHD-0009, FHD-0010, FHD-0011, FHD-0012, FHD-0013, FHD-0014, FHD-0015, FHD-0029]
touches: [packages/sf/hooks/register.tsx, packages/sf/src/view.ts, packages/sf/src/dispatch.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 03:28
updated: 2026-12-05 03:48
branch: task/FHD-0030-overlay-facts-row-and-actions-u3
base_sha: 4fb6a53dbe69b6bfc756a1c7717b4dd4e7de78f8
pr: https://github.com/assisrafael/agentic-software-factory/pull/150
ci_seen: c94ae2387c5c9ec76e48b4010702d16ec9a882c0
ci_state: green
review_verdict: approved
reviewed_sha: c94ae2387c5c9ec76e48b4010702d16ec9a882c0
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Overlay facts row and actions (U3)

## Goal
The task overlay shows the facts an operator needs and offers the common actions. Finding U3.

## Details
The overlay summary lacks `blocked_reason`, rework/CI/conflict rounds, retries, tokens and cost, and the last agent result; its only action is DONE for human tasks (`hooks/register.tsx:332-338,353-374`). Add a facts row (reason via `blocked_detail`, rounds, retries, tokens, cost when recorded, last run result from `task show`) and buttons RETRY (`task retry`), REVIEW AGAIN (`task review`), RESOLVE (as `/sf:task:resolve`), CANCEL (confirm first), OPEN PR (prints the URL), LAST RUN (`task logs`). All via `view.mjs <action>` like the DONE button; each button only appears when it applies and the action refuses a live agent. Keep the overlay's control-character stripping.

## Acceptance criteria
- Tests for the new `view.mjs` actions (refusals included) and the facts data; the register hook typechecks.
- README describes the overlay actions. All repo checks pass.

## Log

- 2026-12-05 03:22 dispatcher started builder in <worktree>
- 2026-12-05 03:26 decision: CANCEL also refuses a live agent (spec: every action refuses one) rather than stopping it as 'dispatch cancel' does; OPEN PR prints the URL in the overlay notice; LAST RUN shows the latest run's output via taskLogs
- 2026-12-05 03:26 dispatcher pushed task/FHD-0030-overlay-facts-row-and-actions-u3 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/150
- 2026-12-05 03:27 dispatcher started reviewer for c1b53fe
- 2026-12-05 03:28 Acceptance criteria otherwise met: facts row, six buttons shown only when applicable, live-agent refusal, control stripping, README and types updated, dist rebuilt. Did not re-run CI checks.
- 2026-12-05 03:28 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 03:28 dispatcher started builder in <worktree>
- 2026-12-05 03:47 dispatcher started reviewer for c94ae23
- 2026-12-05 03:48 Round 1 must-fix resolved: taskAction now passes a 60s timeout to runView (register.tsx:295), like loadTrace. Round 1 nits (liveOf dedupe, thin success-path tests, factsOf polling cost) remain, non-blocking. Did not re-run CI checks.
- 2026-12-05 03:48 review approved (round 2), merging
- 2026-12-05 03:48 PR https://github.com/assisrafael/agentic-software-factory/pull/150 labeled approved
- 2026-12-05 03:48 PR https://github.com/assisrafael/agentic-software-factory/pull/150 (approved) merged into main on GitHub
- 2026-12-05 03:48 done: PR merged by the dispatcher
- 2026-12-05 03:48 removed worktree <worktree>

## Result

Rework round 1: fixed the must-fix. taskAction in packages/sf/hooks/register.tsx now runs view.mjs with a 60s timeout (like loadTrace), so cancel/resolve no longer get killed at 10s. Nits not done (liveOf dedupe, extra success-path tests, factsOf polling cost). pnpm build ok, pnpm test 631 pass / 0 fail.

## Review

### Round 1 (2026-12-05 03:28) - reviewer run cc17d7e3

- **must-fix** `packages/sf/hooks/register.tsx:295` taskAction runs view.mjs with runView's default 10s timeout. CANCEL (gh pr close, worktree remove, branch delete) and RESOLVE (git fetch, merge, push, gh label) do network/git work that can exceed 10s. loadTrace, which also runs git and gh, passes 60000 for this reason. A kill mid-way leaves partial state: PR closed but task not cancelled, or branch merged but not pushed with the approved label still on. On timeout the notice also falls back to raw stderr. Pass a longer timeout (e.g. 60000) for cancel and resolve, or for all overlay actions.

- **nit** `packages/sf/src/view.ts:489` liveOf duplicates liveAgentsOf in projects.ts (non-exported). Export and reuse it instead of a third copy of the AGENT_KINDS/readRecord/isAlive logic.

- **nit** `packages/sf/test/view-actions.test.ts:56` Tests are thin on success paths: lastrun only asserts typeof string, and review and resolve success are not exercised (only refusals). Assert the lastrun content (the worker_finished event result) and a review re-queue.

- **nit** `packages/sf/src/view.ts:521` factsOf calls showTask and spendBySubject on every overlay poll (every 5s); each re-reads events.jsonl. Probably fine, but it works against the cheaper polling done in U5/U9.

**Verdict: changes_requested** (c1b53fe)

### Round 2 (2026-12-05 03:48) - reviewer run 51a4395e

- **nit** `packages/sf/src/view.ts:489` Carried over from round 1: liveOf still duplicates liveAgentsOf in projects.ts; success paths of review/resolve/lastrun are still lightly tested.

**Verdict: approved** (c94ae23)
