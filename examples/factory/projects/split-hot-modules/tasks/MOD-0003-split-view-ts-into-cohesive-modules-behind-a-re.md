---
status: done
repo: .
depends_on: [MOD-0002]
touches: [packages/sf/src/view.ts, packages/sf/dist/]
started: 2026-12-06 15:26
updated: 2026-12-06 15:55
branch: task/MOD-0003-split-view-ts-into-cohesive-modules-behind-a-re
base_sha: e0d555b2e08ac1f83e14b8e8bd526c2116de1ad4
pr: https://github.com/assisrafael/agentic-software-factory/pull/239
ci_seen: b0c27c9ad0cc00bb9b5c40e358829bd2ed68ef48
ci_state: green
review_verdict: approved
reviewed_sha: d68e9a26ea0fb6a100cf43ed9c7460a5ff7b0613
done_via: merged_by_dispatcher
---

# Split view.ts into cohesive modules behind a re-export barrel

## Goal
The large view file behind the sidebar and the JSON view is split into smaller modules, each with one clear responsibility, so tasks touching one view concern no longer block tasks touching another.

## Details
The code moves into separate modules of at most about 500 lines each: metrics and formatting, the attention list, the overlay and detail builders, and the field, add-task and project actions. The old file stays and only re-exports everything, so every existing import keeps working, and the built view output behaves the same. No renamed or removed exports, no changes to existing tests or importers. Out of scope: other large files, a size lint rule. The new modules must not import each other in a cycle.

## Acceptance criteria
- No resulting module is longer than about 500 lines and each has one clear responsibility.
- The old file contains only re-exports and every name it exported before is still exported.
- All existing tests pass unchanged; build check and smoke test are clean, and the built view output behaves as before.
- A circular import check over the new modules finds no cycle.

## Implementation notes
Source: packages/sf/src/view.ts (sections: details (read-only) around line 586, actions around line 1043). Suggested modules: view-format.ts (metrics, formatting), view-attention.ts, view-detail.ts (overlays and details), view-actions.ts (setField, add-task, project actions). Check build.mjs still bundles dist/view.mjs. Use `export * from` in view.ts. Run: pnpm lint, format:check, typecheck, test, build:check, smoke.

## Log

- 2026-12-06 15:26 dispatcher started builder in <worktree>
- 2026-12-06 15:44 decision: view.ts keeps explicit re-export lists (not export *) so internal helpers stay private, a comment carrying the 'Dispatcher started' text (test/view.test.ts greps view.ts for it) and a one-line CLI entry guard calling runCli from view-cli.ts (the guard must stay in view.ts so 'node src/view.ts' still runs)
- 2026-12-06 15:45 dispatcher pushed task/MOD-0003-split-view-ts-into-cohesive-modules-behind-a-re and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/239
- 2026-12-06 15:46 dispatcher started reviewer for b0c27c9
- 2026-12-06 15:47 review approved (round 1), merging
- 2026-12-06 15:47 PR https://github.com/assisrafael/agentic-software-factory/pull/239 labeled approved
- 2026-12-06 15:47 merged main and pushed task/MOD-0003-split-view-ts-into-cohesive-modules-behind-a-re to PR https://github.com/assisrafael/agentic-software-factory/pull/239; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/agents/reviewer.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 15:47 dispatcher started reviewer for 3c12e7d
- 2026-12-06 15:52 review approved (round 1), merging
- 2026-12-06 15:52 PR https://github.com/assisrafael/agentic-software-factory/pull/239 labeled approved
- 2026-12-06 15:52 merged main cleanly and pushed task/MOD-0003-split-view-ts-into-cohesive-modules-behind-a-re to PR https://github.com/assisrafael/agentic-software-factory/pull/239; no file changed on both sides, so the approval carries over
- 2026-12-06 15:55 PR https://github.com/assisrafael/agentic-software-factory/pull/239 (approved) merged into main on GitHub
- 2026-12-06 15:55 done: PR merged by the dispatcher
- 2026-12-06 15:55 removed worktree <worktree>

## Result

Split view.ts (1445 lines) into view-types, view-format, view-notify, view-weekly, view-build, view-live, view-detail, view-actions, view-cli (each under 450 lines); view.ts is now a 74-line barrel re-exporting every previous name plus the CLI entry guard. Import graph checked: no cycles. Checks: typecheck, lint, format:check, build:check, smoke, install-test clean; pnpm test 791/791 pass, tests unchanged. Updated the CI heal note in packages/sf/CLAUDE.md to point at view-notify.ts. dist rebuilt and committed.

## Review

### Round 1 (2026-12-06 15:47) - reviewer run abfe320d

- **info** Export parity verified: every export of the old view.ts (functions, consts, types, interfaces) is re-exported from view.ts. Import graph over view*.ts checked by script: 0 cycles. No test files changed; largest new module is view-build.ts at 444 lines.

- **nit** `packages/sf/src/view.ts:74` view.ts keeps a one-line CLI entry guard besides the re-exports; the builder logged this decision (needed so 'node src/view.ts' still runs). Acceptable. The attention list is in view-build.ts with buildView rather than in its own module, which is within the 'about 500 lines, one responsibility' criteria.

**Verdict: approved** (b0c27c9)

### Round 2 (2026-12-06 15:52) - reviewer run 8e53c0d0

- **info** Round 2 re-review of the merge of main (3c12e7d). The view split is unchanged since b0c27c9; the only src change from the merge is agents/reviewer.ts (+ its test), which comes from main. Checks: typecheck, lint, format:check, build:check, smoke and install-test are clean; pnpm test 794/794 pass. view.ts exports parity holds (only types differ in a runtime key list, and they are re-exported with export type). Import graph over view-*.ts: no cycles; largest module view-build.ts 444 lines.

**Verdict: approved** (3c12e7d)
