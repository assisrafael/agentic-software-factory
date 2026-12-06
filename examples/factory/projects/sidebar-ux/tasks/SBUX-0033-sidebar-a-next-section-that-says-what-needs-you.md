---
status: done
repo: .
depends_on: [SBUX-0028]
touches: [packages/sf/hooks/OverviewTab.tsx, packages/sf/hooks/shared.ts, packages/sf/hooks/register.test.tsx]
started: 2026-12-06 15:46
updated: 2026-12-06 15:51
branch: task/SBUX-0033-sidebar-a-next-section-that-says-what-needs-you
base_sha: 20de6cbad0f833388b419f7f87963f387293a466
pr: https://github.com/assisrafael/agentic-software-factory/pull/240
ci_seen: b62bf3911d97ca25d080bb42be3a61bcac7ef251
ci_state: green
review_verdict: approved
reviewed_sha: b62bf3911d97ca25d080bb42be3a61bcac7ef251
done_via: merged_by_dispatcher
---

# Sidebar: a Next section that says what needs you

## Goal
A person opening the sidebar sees what to do next and how, without reading the attention list or looking up a command.

## Details
- A `Next` section near the top of the Overview tab. It shows the single most urgent thing that needs the person, in one line with the reason, and under it the exact command or button for it (for example `/sf:task:retry SBUX-0027`, or a button that opens the held PR).
- Urgency follows the attention list's order. When nothing needs the person it says so (`Nothing needs you`).
- The command line can be put into the prompt box with one click.
- Out of scope: a new way to rank attention items; the existing order is reused.

## Acceptance criteria
- With a blocked task, the section names it, gives its reason and shows the command that retries it.
- With a held PR, the section shows the button that opens it.
- With nothing needing the person, the section reads `Nothing needs you`.
- Clicking the command puts it into the prompt box without running it.

## Implementation notes
Take the first entry of `attentionItems` and its action; `$.prompt` offers a way to put text in the prompt box (check the API). The hints for each action already exist in the attention list. Run the mod's tests with `claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types` (the host runs every test file under a folder; see the Sidebar mod tests step in `.github/workflows/ci.yml`). A render that the host rejects shows as an empty sidebar and in that run as `ui.render hook was skipped`: `Button` takes `plain` only as `true` or absent, the text field is `Input` (`onInput`), and command names allow letters, digits, `_` and `-` only.

## Log

- 2026-12-06 15:46 dispatcher started builder in <worktree>
- 2026-12-06 15:48 decision: Next section uses $.prompt.fill (replace mode) for the command; merge/review items get an 'Open <task>' button into the task overlay, which holds the MERGE buttons. dispatcher items have no command.
- 2026-12-06 15:48 dispatcher pushed task/SBUX-0033-sidebar-a-next-section-that-says-what-needs-you and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/240
- 2026-12-06 15:50 dispatcher started reviewer for b62bf39
- 2026-12-06 15:50 review approved (round 1), merging
- 2026-12-06 15:50 PR https://github.com/assisrafael/agentic-software-factory/pull/240 labeled approved
- 2026-12-06 15:51 PR https://github.com/assisrafael/agentic-software-factory/pull/240 (approved) merged into main on GitHub
- 2026-12-06 15:51 done: PR merged by the dispatcher
- 2026-12-06 15:51 removed worktree <worktree>

## Result

Added a Next section at the top of the Overview tab: first attentionItems entry (existing order) with its reason, plus a clickable command line (/sf:task:retry, :done, project:done, project:resume) that fills the prompt box via $.prompt.fill without running it, or an Open button for merge/review items; 'Nothing needs you' when empty. Tests added in register.test.tsx; mod tests (claude plugin test on a copy) 37 pass, oxfmt check clean.

## Review

### Round 1 (2026-12-06 15:50) - reviewer run f03eb537

- **nit** `packages/sf/hooks/OverviewTab.tsx:67` Next takes attentionItems[0] (data order: do, then per-row blocked/merge/review, CI-heal, dispatcher), but the Attention list below renders in ATTENTION_GROUPS order (merge, review, close, do, unblock, resume, dispatcher). With a blocked task and a held PR, Next shows the blocked task while the list's first group is merge. This follows the implementation note literally, so it does not block; if 'attention list's order' means the displayed order, sort by ATTENTION_GROUPS index before taking the first.

- **nit** `packages/sf/hooks/OverviewTab.tsx:76` Held-PR 'button that opens it' opens the task overlay (which holds the MERGE buttons), not the PR URL; this is logged as a decision and matches the criteria's intent. For dispatcher items (no target) Next shows only the reason line with no command or button; acceptable, but the section then has nothing actionable.

- **info** Next's empty line ('Nothing needs you') and the existing '✓ nothing needs you' line further down now both show when idle; consider dropping the lower one in a later task. Tests cover blocked+command click (fills prompt, not run), held-PR button, and the empty state; CI is green.

**Verdict: approved** (b62bf39)
