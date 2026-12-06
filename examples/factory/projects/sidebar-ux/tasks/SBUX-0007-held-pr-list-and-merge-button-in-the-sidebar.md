---
status: done
repo: .
depends_on: [SBUX-0006, SBUX-0004]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 20:31
updated: 2026-12-05 20:36
branch: task/SBUX-0007-held-pr-list-and-merge-button-in-the-sidebar
base_sha: 69316cf91eebc87e76139baec4e3c0e72cdb6ea8
pr: https://github.com/assisrafael/agentic-software-factory/pull/186
ci_state: green
review_verdict: approved
reviewed_sha: e22a104522a7e655ca106c1472267e4504a08baf
done_via: merged_by_dispatcher
---

# Held PR list and MERGE button in the sidebar

## Goal
The sidebar shows held PRs and a MERGE button that queues the merge.

## Details
Render a held-PR section from heldPrs with CI state, verdict and why held, each entry opening its task or PR. MERGE confirms with a second click, calls the merge action and then shows it as queued. No gh pr merge from the mod.

## Acceptance criteria
register.test.tsx: section lists held PRs, MERGE confirms before acting, queued state shown, refusal text shown.

## Log

- 2026-12-05 20:31 dispatcher started builder in <worktree>
- 2026-12-05 20:33 decision: Queued state comes from heldPrs[].queued on the next poll; the merge answer (queued text or refusal) is kept per task in view.mergeNotice and shown under the entry.
- 2026-12-05 20:33 assumption: The mod tests add-a-task and plan-usage already fail on the base under 'claude plugin test' (unrelated to this task).
- 2026-12-05 20:33 dispatcher pushed task/SBUX-0007-held-pr-list-and-merge-button-in-the-sidebar and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/186
- 2026-12-05 20:35 dispatcher started reviewer for e22a104
- 2026-12-05 20:36 Checked the diff against Goal, Details and acceptance criteria. register.test.tsx covers the list (CI, verdict, why held), MERGE needing a second click before acting, the queued state, and the refusal text with MERGE staying. The mod calls 'view.mjs merge', which maps to releaseTask, and never runs gh. No new blocking calls. Scope is limited to register.tsx, its test and types/index.d.ts. CI is green on this tip.
- 2026-12-05 20:36 review approved (round 1), merging
- 2026-12-05 20:36 PR https://github.com/assisrafael/agentic-software-factory/pull/186 labeled approved
- 2026-12-05 20:36 PR https://github.com/assisrafael/agentic-software-factory/pull/186 (approved) merged into main on GitHub
- 2026-12-05 20:36 done: PR merged by the dispatcher
- 2026-12-05 20:36 removed worktree <worktree>

## Result

Sidebar now has a Held PRs section from view heldPrs: each entry opens its task, shows CI, verdict, why held and PR, and has MERGE (second click confirms, 5s timeout) that calls 'view.mjs merge <task>' (no gh), then shows 'merge queued' or the refusal text. Added HeldPr type and state fields, two tests in register.test.tsx (list/confirm/queued, refusal). typecheck, lint, format:check pass; claude plugin test: new tests pass, the existing add-a-task and plan-usage mod tests fail on the base too.

## Review

### Round 1 (2026-12-05 20:36) - reviewer run d3d1acb7

- **nit** `packages/sf/README.md:12` packages/sf/CLAUDE.md says to keep the README in sync with behavior changes. The sidebar-mod paragraph lists the buttons but not the new Held PRs section (CI, verdict, why held, two-click MERGE that runs 'view.mjs merge', queued state, refusal text). Add a sentence.

- **nit** `packages/sf/hooks/register.tsx:890` The MERGE confirm fallback timer is not tied to the press that started it. Press MERGE on A, then on B within 5s: A's timer sees mergeConfirm !== A and does nothing, but if the user presses A again, an older timer for A can clear the new confirmation early. The Stop confirm has the same pattern, so this is minor.

- **nit** `packages/sf/hooks/register.tsx:897` mergeNotice[task] is never cleared. A refusal such as 'CI is failing' stays under the entry after the cause is fixed, until the task leaves heldPrs or the mod restarts. Consider clearing it when a new MERGE press starts.

**Verdict: approved** (e22a104)
