---
status: done
repo: .
depends_on: []
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/src/view.ts, packages/sf/test/, packages/sf/README.md]
overlap: off
started: 2026-12-05 16:49
updated: 2026-12-05 17:17
branch: task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or
base_sha: d8a837c15ba89846164ceeb748b59b3107d5f280
pr: https://github.com/assisrafael/agentic-software-factory/pull/165
ci_seen: 8e3133e51ebb0438264951917838443e8d8a7d22
ci_state: green
review_verdict: approved
reviewed_sha: 3255a45c01a8ddffc2f884c2898466e0079ca2a9
conflict_round: 0
blocked_reason: 
blocked_detail: 
done_via: merged_by_dispatcher
---

# Compact log lines in the sidebar: task ID, time or date, short PR links

## Goal
The last lines of `dispatcher.log` at the bottom of the sidebar are shorter and easier to read: each line is `[<time-or-date> <task-id>] <message>`: the prefix holds a time for today or a date for an earlier day, then the task as a clickable ID, and a PR URL in the message becomes `PR #<n>`. Example: `[10:45 FHD-0041] CI on PR #159 is not for the current tip yet; waiting`.

## Details
Today a line reads `[12-05 10:45] FHD-0041-quality-report-count-only-gating-workflows-and-m: CI on PR https://github.com/<owner>/<repo>/pull/159 is not for the current tip yet; waiting`. The sidebar strips only the year (`register.tsx`, `l.replace(/^\[\d{4}-/, '[')`), and the long task name and the date leave little room for the message, which `fit()` then cuts. The data comes from `logTail` in `packages/sf/src/view.ts`.
- **Display only.** `dispatcher.log` and the other consumers of it (metrics, the review reports, greps) are unchanged; the shortening happens in the view and the mod.
- **Format:** `[<time-or-date> <task-id>] <message>`, with the brackets as in the log. A line with no task is `[<time-or-date>] <message>`.
- **Task ID:** replace the leading task name of a line (the `<name>:` before the message) by the task's ID, moved into the prefix: the project id and number for a project task (`FHD-0041`), `T00001` for an ad hoc task with a `T` number, the whole name for an old ad hoc task without an ID. Find the task by its full name among the view's task rows. Make the ID inside the brackets a button that opens the task overlay, like a task row; the rest of the prefix and the message stay plain text. A line without a task (the dispatcher, a project) has no button.
- **Time or date:** a line stamped today (the sidebar's current date) shows `HH:MM`. A line from an earlier day shows `MM-DD`, with no time. Lines from a previous year show `YYYY-MM-DD`.
- **PR links:** a GitHub pull request URL in the line text becomes `PR #<n>`.
- Apply the same shortening in `watch.mjs` where it prints the log tail (plain text there, without a button); document the format in the README.

## Acceptance criteria
- Tests: a line from today for `FHD-0041-…` renders as `[10:45 FHD-0041] …`; a line from yesterday renders `[12-04 FHD-0041] …`; an ad hoc task shows its `T0000n` ID and an old ad hoc name stays whole; a PR URL becomes `PR #159`; a line with no task renders as `[10:45] …`; pressing the ID opens that task's overlay.
- `dispatcher.log` content is unchanged. All repo checks pass and `dist/` is rebuilt.

## Log

- 2026-12-05 11:19 dispatcher started builder in <worktree>
- 2026-12-05 11:33 decision: Log shortening lives in src/logline.ts (used by watch.ts) with a standalone copy in hooks/register.tsx, since the mod imports nothing from src; a truncated task name in a log line is matched to a row by prefix.
- 2026-12-05 11:33 assumption: A PR URL preceded by 'PR ' collapses to 'PR #n' (not 'PR PR #n'), matching the task's example.
- 2026-12-05 11:33 dispatcher pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/165
- 2026-12-05 11:36 dispatcher started reviewer for 8d5e730
- 2026-12-05 11:37 Reviewed the diff against the task. Display-only change: dispatcher.log is untouched, and src/logline.ts and its copy in hooks/register.tsx agree. Verified: test/logline.test.ts passes (5/5), oxfmt check is clean, log task names are truncated to 50 chars (so prefix matching is needed) and the ID is a button that opens the task overlay. README documents the format. dist/ was rebuilt.
- 2026-12-05 11:37 review approved (round 1), merging
- 2026-12-05 11:37 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 11:37 PR https://github.com/assisrafael/agentic-software-factory/pull/165 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 11:37 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 11:46 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated dist with pnpm build, added it. Typecheck, lint and tests (642 pass, 0 fail) pass.
- 2026-12-05 11:46 conflicts resolved at ef8f9cd; the new tip gets a new review
- 2026-12-05 11:46 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or to PR https://github.com/assisrafael/agentic-software-factory/pull/165
- 2026-12-05 11:46 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or: GitHub had 8d5e730, the tip is ef8f9cd
- 2026-12-05 11:51 dispatcher started reviewer for ef8f9cd
- 2026-12-05 11:51 Round 2: tip ef8f9cd is the round-1 commit 8d5e730 plus a merge of origin/main (#163: rules/common.md, planner prompt, task/add.md, README line, dist). The merge adds nothing beyond main's own changes; the task's code (src/logline.ts, watch.ts, hooks/register.tsx, tests, README paragraph) is unchanged since round 1. The two round-1 nits still stand and do not block.
- 2026-12-05 11:51 review approved (round 1), merging
- 2026-12-05 11:51 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 11:51 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 2 of 5)
- 2026-12-05 11:56 resolver hit the usage limit (You've hit your 5-hour limit · resets 2:50pm (UTC)); new agents wait until 14:51 UTC
- 2026-12-05 11:56 resolver ended without finishing the merge (log: <factory>/.dispatcher/logs/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or.resolve.log); the merge is aborted and will be retried
- 2026-12-05 14:51 PR https://github.com/assisrafael/agentic-software-factory/pull/165 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:51 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 3 of 5)
- 2026-12-05 14:55 Only packages/sf/dist/.src-hash conflicted (generated): took ours, rebuilt with pnpm build, staged result. Typecheck, lint pass; tests 181 pass, 0 fail.
- 2026-12-05 15:01 conflicts resolved at d5602af; the new tip gets a new review
- 2026-12-05 15:01 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or to PR https://github.com/assisrafael/agentic-software-factory/pull/165
- 2026-12-05 15:01 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or: GitHub had ef8f9cd, the tip is d5602af
- 2026-12-05 15:03 dispatcher started reviewer for d5602af
- 2026-12-05 15:04 Round 3: tip d5602af is ef8f9cd plus a merge of origin/main (#166, #167: rules, planner, task-add, validate, dist). The task's own files (src/logline.ts, src/watch.ts, hooks/register.tsx and test, test/logline.test.ts, README paragraph) are unchanged since 8d5e730. The merge adds nothing beyond main's changes. The two round-1 nits still stand and do not block.
- 2026-12-05 15:04 review approved (round 1), merging
- 2026-12-05 15:04 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 15:04 PR https://github.com/assisrafael/agentic-software-factory/pull/165 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 15:04 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 4 of 5)
- 2026-12-05 15:08 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated with pnpm build, added dist. Lint clean, 645 tests pass.
- 2026-12-05 15:08 conflicts resolved at 0dc60de; the new tip gets a new review
- 2026-12-05 15:08 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or to PR https://github.com/assisrafael/agentic-software-factory/pull/165
- 2026-12-05 15:08 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or: GitHub had d5602af, the tip is 0dc60de
- 2026-12-05 15:10 dispatcher started reviewer for 0dc60de
- 2026-12-05 15:10 Round 4: tip 0dc60de is d5602af plus a merge of origin/main (#162 sidebar progress bar counts open work: view.ts, watch.ts bar lines, README line, view-open-counts test, dist). The task's own files (src/logline.ts, the log-tail code in watch.ts and hooks/register.tsx, tests, README paragraph) are unchanged; the merge adds only main's changes. The two round-1 nits still stand and do not block.
- 2026-12-05 15:10 review approved (round 1), merging
- 2026-12-05 15:10 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 15:11 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 5 of 5)
- 2026-12-05 15:22 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated dist with pnpm build (sf+meta), staged. Typecheck and lint clean; tests pass (210 pass, 0 fail; full run cut by my timeout).
- 2026-12-05 15:29 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or: GitHub had 0dc60de, the tip is a91e39c
- 2026-12-05 15:30 conflicts resolved at a91e39c; the new tip gets a new review
- 2026-12-05 15:30 pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or to PR https://github.com/assisrafael/agentic-software-factory/pull/165
- 2026-12-05 15:31 dispatcher started reviewer for a91e39c
- 2026-12-05 15:31 Round 5: tip a91e39c is 0dc60de plus a merge of origin/main (#168: command timing, waits report; lib.ts, pass.ts, repocmds, dist). The task's own files (src/logline.ts, log-tail code in watch.ts and hooks/register.tsx, tests, README paragraph) are unchanged since round 1; diff against main is only those 8 files. The two round-1 nits still stand and do not block.
- 2026-12-05 15:31 review approved (round 1), merging
- 2026-12-05 15:31 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 15:32 merging the base branch conflicted in packages/sf/dist/.src-hash, packages/sf/hooks/register.test.tsx, and the conflict limit (merge.max_conflict_rounds) is reached; needs a human
- 2026-12-05 16:48 retried by a person (rounds reset)
- 2026-12-05 16:49 dispatcher started builder in <worktree>
- 2026-12-05 17:10 dispatcher started reviewer for 8e3133e
- 2026-12-05 17:11 Round 6: tip 8e3133e is the previous work plus a merge of origin/main (#171 waits report, #169, #170 merge queue). Task files (src/logline.ts, log-tail code in watch.ts and hooks/register.tsx, register.test.tsx log-line test, test/logline.test.ts, README paragraph) are unchanged in behaviour; diff against main is 8 files. The register.test.tsx conflict was resolved keeping both sides (the engine() helper gained a view parameter). CI is green. The two round-1 nits still stand and do not block.
- 2026-12-05 17:11 review approved (round 1), merging
- 2026-12-05 17:11 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 17:11 merged main cleanly and pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or to PR https://github.com/assisrafael/agentic-software-factory/pull/165; packages/sf/README.md changed on both sides, so the new tip gets a new review
- 2026-12-05 17:11 dispatcher started reviewer for 6a8947d
- 2026-12-05 17:14 Round 7: tip 6a8947d is the previous work plus a merge of origin/main (#172 rules, #173 recorded-order test). Task files (src/logline.ts, log-tail code in watch.ts and hooks/register.tsx, tests, README paragraph) unchanged; diff against main is 8 files. typecheck, lint, format:check, build:check clean; pnpm test 663 pass, 0 fail. The two round-1 nits still stand and do not block.
- 2026-12-05 17:14 review approved (round 1), merging
- 2026-12-05 17:14 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 17:14 merged main and pushed task/SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or to PR https://github.com/assisrafael/agentic-software-factory/pull/165; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/lib.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 17:14 dispatcher started reviewer for 3255a45
- 2026-12-05 17:17 Round 8: tip 3255a45 is the previous work plus a merge of origin/main (#174 runAsync/gitAsync: lib.ts, lib.test.ts, dist). Task files (src/logline.ts, log-tail code in watch.ts and hooks/register.tsx, tests, README paragraph) unchanged; diff against main is those 8 files. typecheck, lint, format:check, build:check clean; pnpm test 667 pass, 0 fail. No new blocking calls from the task. The two round-1 nits still stand and do not block.
- 2026-12-05 17:17 review approved (round 1), merging
- 2026-12-05 17:17 PR https://github.com/assisrafael/agentic-software-factory/pull/165 labeled approved
- 2026-12-05 17:17 PR https://github.com/assisrafael/agentic-software-factory/pull/165 (approved) merged into main on GitHub
- 2026-12-05 17:17 done: PR merged by the dispatcher
- 2026-12-05 17:17 removed worktree <worktree>

## Result

Merged origin/main into the branch. Conflicts were in generated dist/.src-hash (rebuilt) and hooks/register.test.tsx (kept both sides: main's new dispatcher-button/closed-projects tests and the log-line test; the engine mock now handles both the actions and the custom view). The log-line feature is unchanged. pnpm build, typecheck, lint and test pass (657 pass, 0 fail).

## Review

### Round 1 (2026-12-05 11:37) - reviewer run b0f4fdbd

- **nit** `packages/sf/src/logline.ts:22` A log token is matched to a task row by prefix (names.find(n => n.startsWith(tok))), and a token such as 'ci' or 'paused' that happens to prefix a task name would be taken as a task. Real log lines use full or 50-char-truncated names, so this is unlikely. Requiring the token to be at least as long as a task ID, or to match TASK_ID, would remove the risk.

- **nit** `packages/sf/hooks/register.test.tsx:190` The 'earlier day' assertion matches either MM-DD or YYYY-MM-DD with one regex and the date comes from new Date(), so a run across midnight could flake. The exact-format cases are covered in test/logline.test.ts.

- **info** The builder's Result says the plan-usage countdown test in hooks/register.test.tsx fails with 'session.usage registered twice' and that they did not check whether it already failed before the change. The diff does not touch that code, and CI is green on this tip. I could not run the mod tests here: 'claude plugin test packages/sf' scans every test file as a mod file and fails them all.

**Verdict: approved** (8d5e730)

### Round 2 (2026-12-05 11:51) - reviewer run fb934af6

**Verdict: approved** (ef8f9cd)

### Round 3 (2026-12-05 15:04) - reviewer run 1d86bcd1

**Verdict: approved** (d5602af)

### Round 4 (2026-12-05 15:10) - reviewer run 681bac71

**Verdict: approved** (0dc60de)

### Round 5 (2026-12-05 15:31) - reviewer run 68d69264

**Verdict: approved** (a91e39c)

### Round 6 (2026-12-05 17:11) - reviewer run 2bdb3497

**Verdict: approved** (8e3133e)

### Round 7 (2026-12-05 17:14) - reviewer run b2b4a72f

**Verdict: approved** (6a8947d)

### Round 8 (2026-12-05 17:17) - reviewer run 18af680c

**Verdict: approved** (3255a45)
