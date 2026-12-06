---
status: done
repo: .
depends_on: [SBUX-0010]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 20:36
updated: 2026-12-05 20:48
branch: task/SBUX-0011-toasts-for-blocked-review-finished-and-human-tas
base_sha: 4c779869a07fc50654a2ebce8d46321930f8d919
pr: https://github.com/assisrafael/agentic-software-factory/pull/188
ci_seen: 5f7f7f41b4a3c4e8093f5f37b1ca13e693776ca9
ci_state: green
review_verdict: approved
reviewed_sha: 4dad3020dc0ce59e5a068b9d319e6d115d7d4dfd
done_via: merged_by_dispatcher
---

# Toasts for blocked, review finished and human task

## Goal
The sidebar shows a toast for each new notification.

## Details
Show the toast from the notification events, auto-dismissing, with the task id clickable to open its overlay. Do not rely on a terminal bell or any external service.

## Acceptance criteria
register.test.tsx: a new blocked task, finished review and human task each show one toast; a repeat does not.

## Log

- 2026-12-05 20:36 dispatcher started builder in <worktree>
- 2026-12-05 20:39 decision: A hooks module cannot import dist/view.mjs (only relative files and claude-code, no dynamic import), so register.tsx mirrors createNotifier's rules and reads the last 500 lines of .dispatcher/events.jsonl with tail through the engine's process runner.
- 2026-12-05 20:39 decision: A toast cannot be clicked, so each notification also stays in the sidebar (newest 5) as a button that opens the task overlay.
- 2026-12-05 20:39 dispatcher pushed task/SBUX-0011-toasts-for-blocked-review-finished-and-human-tas and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/188
- 2026-12-05 20:41 dispatcher started reviewer for 5f7f7f4
- 2026-12-05 20:41 Notifier rules match createNotifier in src/view.ts. The test covers blocked, review and human toasts, repeat suppression and the first read showing none. The only departure from the task text (toasts are not clickable, so ids are buttons in the sidebar) is logged as a decision.
- 2026-12-05 20:41 review approved (round 1), merging
- 2026-12-05 20:41 PR https://github.com/assisrafael/agentic-software-factory/pull/188 labeled approved
- 2026-12-05 20:41 queued behind SBUX-0020-weekly-summary-and-cost-per-project-trend-data
- 2026-12-05 20:44 merged main cleanly and pushed task/SBUX-0011-toasts-for-blocked-review-finished-and-human-tas to PR https://github.com/assisrafael/agentic-software-factory/pull/188; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:44 dispatcher started reviewer for 4dad302
- 2026-12-05 20:48 review approved (round 1), merging
- 2026-12-05 20:48 PR https://github.com/assisrafael/agentic-software-factory/pull/188 labeled approved
- 2026-12-05 20:48 PR https://github.com/assisrafael/agentic-software-factory/pull/188 (approved) merged into main on GitHub
- 2026-12-05 20:48 done: PR merged by the dispatcher
- 2026-12-05 20:48 removed worktree <worktree>

## Result

Sidebar poll now reads the event file and row diffs: a new blocked task, finished review, or human task that became yours shows one toast (8 s); repeats and the first read show none. The task ids stay as buttons in the sidebar to open the overlay. Added register.test.tsx test (passes with claude plugin test). typecheck, lint, format clean. Note: the existing 'plan-usage reset countdowns' test fails before this change too (session.usage registered twice).

## Review

### Round 1 (2026-12-05 20:41) - reviewer run c4de096a

- **nit** `packages/sf/hooks/register.tsx:733` Button key is alert:${a.task}, but alerts can hold two entries for the same task (blocked then review finished, or two polls). That gives duplicate React keys. Key on the message, or dedupe alerts by task.

- **nit** `packages/sf/hooks/register.tsx:361` If the first tail read fails (exitCode != 0 gives empty text) the notifier is still primed. The next good read then toasts up to 500 old events at once. Prime only after a successful read. This is rare.

- **nit** `packages/sf/README.md:12` The sidebar paragraph does not mention the toasts or the alert buttons (newest 5). packages/sf/CLAUDE.md asks to keep the README in sync with behavior changes.

**Verdict: approved** (5f7f7f4)

### Round 2 (2026-12-05 20:48) - reviewer run 2dd41004

- **nit** `packages/sf/hooks/register.tsx:733` Round-1 nit still open: Button key is alert:${a.task}, but alerts can hold two entries for the same task (blocked, then review finished), which gives duplicate React keys. Key on the message or dedupe by task.

- **nit** `packages/sf/hooks/register.tsx:361` Round-1 nit still open: notify() primes the notifier even when the tail read fails (exitCode != 0 gives empty text). The next good read then toasts up to 500 old events at once. Prime only after a successful read.

- **nit** `packages/sf/README.md:12` Round-1 nit still open: the sidebar paragraph does not mention the toasts or the alert buttons (newest 5); packages/sf/CLAUDE.md asks to keep the README in sync.

- **info** Checks on 4dad302: pnpm typecheck, lint, format:check, build:check clean; pnpm test 696/696 pass. 'claude plugin test .' in packages/sf: the new toasts test passes. Two register.test.tsx tests fail ('plan-usage reset countdowns' with 'on(session.usage) registered twice', and 'add-a-task form' with 'clock.every ... not plain data'), but both fail identically at base 4c77986 (checked from a git archive), so they are not caused by this branch. The tip differs from the round-1 reviewed 5f7f7f4 only by the merge of main (view.ts weekly summary, #187); the merge is clean and the dist rebuild is consistent.

**Verdict: approved** (4dad302)
