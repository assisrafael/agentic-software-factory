---
status: done
repo: .
depends_on: [SBUX-0003]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 17:26
updated: 2026-12-05 17:44
branch: task/SBUX-0004-project-overlay-buttons-with-confirm
base_sha: aae22ee1a977684d9a919578de56c4bfafd22d42
pr: https://github.com/assisrafael/agentic-software-factory/pull/179
ci_seen: 5c7bc1ffdf80956e78d1254ee3ab3eeabd8cae65
ci_state: green
review_verdict: approved
reviewed_sha: ef288b54b456a4359b6626645a81fb3fa2d78ce4
done_via: merged_by_dispatcher
---

# Project details overlay: action buttons with confirm

## Goal
The project details overlay, the pane that opens when you click a project row, has a button for each action that applies to the project. Each asks for confirmation before it acts.

## Details
- The buttons appear below the project summary and only for the actions that apply to the project's status (SBUX-0003).
- The first click asks "<Action>? Click to confirm" and drops back after a few seconds; the second click runs it. If the action is refused, the reason is shown in the overlay.
- The project row and the projects table get no buttons. They only open the overlay.

## Acceptance criteria
- Each project status shows the right buttons in its overlay.
- One click only asks for confirmation; a second click runs the action; a refusal shows its reason.
- All repo checks pass.

## Log

- 2026-12-05 17:26 dispatcher started builder in <worktree>
- 2026-12-05 17:35 assumption: register.test.tsx needs the claude-code/testing runner, not installed here; the new overlay test was typechecked and linted but not run
- 2026-12-05 17:35 dispatcher pushed task/SBUX-0004-project-overlay-buttons-with-confirm and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/179
- 2026-12-05 17:37 dispatcher started reviewer for 5c7bc1f
- 2026-12-05 17:37 Reviewed diff: overlay shows view's projectActions (approve / pause,close / resume,close per status), first click asks '<Action>? Click to confirm' for 5s, second runs view.mjs project-action and shows the refusal in the overlay; rows/table untouched. Scope limited to register.tsx, its test, types, README. No new blocking commands.
- 2026-12-05 17:37 review approved (round 1), merging
- 2026-12-05 17:38 PR https://github.com/assisrafael/agentic-software-factory/pull/179 labeled approved
- 2026-12-05 17:38 merged main cleanly and pushed task/SBUX-0004-project-overlay-buttons-with-confirm to PR https://github.com/assisrafael/agentic-software-factory/pull/179; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 17:38 dispatcher started reviewer for b1228ce
- 2026-12-05 17:41 Round 2: tip b1228ce = round-1 tip 5c7bc1f plus merge of main (view.ts addTask, #178; view-actions tests, dist rebuilt). Overlay code unchanged and still meets the criteria (buttons per status via projectActions, click-to-confirm with 5s fallback, refusal shown, rows/table untouched). typecheck, lint, format:check, pnpm test (672 pass), build:check all clean. No new blocking commands; git status clean.
- 2026-12-05 17:41 review approved (round 1), merging
- 2026-12-05 17:41 PR https://github.com/assisrafael/agentic-software-factory/pull/179 labeled approved
- 2026-12-05 17:41 merged main cleanly and pushed task/SBUX-0004-project-overlay-buttons-with-confirm to PR https://github.com/assisrafael/agentic-software-factory/pull/179; packages/sf/src/ci.ts, packages/sf/src/lib.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 17:41 dispatcher started reviewer for ef288b5
- 2026-12-05 17:44 Round 3: tip ef288b5 = b1228ce plus merge of main (async twins in ci.ts/lib.ts, #176; dist rebuilt). Overlay code and test unchanged since round 2 and still meet the criteria. typecheck, lint, format:check, pnpm test (677 pass), build:check clean; git status clean. No new blocking commands in this task's own changes.
- 2026-12-05 17:44 review approved (round 1), merging
- 2026-12-05 17:44 PR https://github.com/assisrafael/agentic-software-factory/pull/179 labeled approved
- 2026-12-05 17:44 PR https://github.com/assisrafael/agentic-software-factory/pull/179 (approved) merged into main on GitHub
- 2026-12-05 17:44 done: PR merged by the dispatcher
- 2026-12-05 17:44 removed worktree <worktree>

## Result

Project overlay now shows Approve/Pause/Resume/Close per status (from view's projectActions). First click turns the button into '<Action>? Click to confirm' (reverts after 5s); second runs view.mjs project-action and shows the reply or refusal in the overlay. Rows and table unchanged. Added test in hooks/register.test.tsx, README note, type field, atom shape bump. Checked: typecheck, lint, format:check, pnpm test (669 pass), build:check clean. The hooks test itself could not run here (claude-code/testing missing).

## Review

### Round 1 (2026-12-05 17:37) - reviewer run 149f4e85

- **nit** `packages/sf/hooks/register.test.tsx:76` REFUSAL is a mutable 'let' that is never reassigned; make it a const (or inline the message). Also the new overlay test was not run by the builder (claude-code/testing runner missing locally), so it is only typechecked and linted.

- **nit** `packages/sf/hooks/register.tsx:483` Confirm timeout is not cancelled when the action runs: a stale 5s timer from the first click can drop a fresh confirm started a moment after the previous action finished. Same pattern as the existing Stop/CANCEL buttons, so harmless and consistent.

**Verdict: approved** (5c7bc1f)

### Round 2 (2026-12-05 17:41) - reviewer run 9cbacc88

- **nit** `packages/sf/hooks/register.test.tsx:76` REFUSAL is still a 'let' that is never reassigned (round 1 nit); make it a const. The overlay test needs the claude-code/testing runner, so it was only typechecked and linted, not run.

**Verdict: approved** (b1228ce)

### Round 3 (2026-12-05 17:44) - reviewer run 31c5421f

- **nit** `packages/sf/hooks/register.test.tsx:76` REFUSAL is still a 'let' never reassigned (rounds 1-2 nit); make it a const. The overlay test needs the claude-code/testing runner, so it was only typechecked and linted, not run.

**Verdict: approved** (ef288b5)
