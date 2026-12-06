---
status: done
repo: .
depends_on: [SBUX-0025-sidebar-tabs-overview-projects-metrics]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/src/watch.ts]
started: 2026-12-06 05:23
updated: 2026-12-06 05:50
branch: task/SBUX-0026-plan-usage-in-the-status-line
base_sha: c6652a717e2332f9a62686834d97e8807763ea03
pr: https://github.com/assisrafael/agentic-software-factory/pull/214
ci_seen: 9e6a14726abd23108ff98729c3c23daf286a8a6f
ci_state: green
review_verdict: approved
reviewed_sha: ad09f4e4ce8bebd1667f5aa65bf111ae784de83b
done_via: merged_by_dispatcher
---

# Plan usage in the status line

## Goal
Plan usage is shown in the host's status line, always visible whatever tab the sidebar shows, and no longer takes lines in the sidebar.

## Details
The sf plugin's own hooks module (`hooks/register.tsx`, loaded through `hooks/hooks.json`) sets the line with `$.ui.status(text)` whenever it reads the usage (the same `u.rateLimits` it already stores as `limits`), and clears it with `undefined` when there is no reading. One short line, such as `5h ███░░ 62% ↻1h20 · 7d ██░░░ 38% ↻3d`, with the bar colour thresholds of the sidebar; add a hold marker when the dispatcher is holding new agents for the usage limit. Remove the plan usage block from the Overview tab (the exact reset times can stay in Metrics). No new data and no separate plugin.
Where plugin hooks are not allowed (claude-box, `allowManagedHooksOnly`) the status line does not load; `watch.mjs` gets the same line in its header so both views agree (a small change in `src/watch.ts`).

## Acceptance criteria
- With a usage reading the status line shows the 5h and 7d windows with percent and reset; with none it is cleared.
- The usage hold marker appears while the dispatcher holds agents for the limit.
- The sidebar's Overview no longer shows the plan usage block.
- `watch.mjs` shows the same line in its header.
- Existing tests pass; new tests cover the text, the clear and the hold marker.

## Implementation notes
hooks/register.tsx: usage handling (~lines 330-340) and the usage block (~line 867); `LIMIT_LABEL` and the colour helper already exist there. `$.ui.status` takes a string and clears with `undefined`.

## Log

- 2026-12-06 05:23 dispatcher started builder in <worktree>
- 2026-12-06 05:42 decision: watch.mjs has no session, so the hook stores its usage reading via a new 'view usage <json>' command (.dispatcher/usage.json, ignored after 2h) and view json exposes usageLimits and usageHold; watch reads those
- 2026-12-06 05:42 assumption: The spend limit is left out of the status line (not plan usage); Metrics tab was left unchanged.
- 2026-12-06 05:42 dispatcher pushed task/SBUX-0026-plan-usage-in-the-status-line and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/214
- 2026-12-06 05:44 dispatcher started reviewer for 9e6a147
- 2026-12-06 05:44 Acceptance criteria met: status line via $.ui.status with 5h/7d bar, percent and reset, cleared with undefined, hold marker; Overview usage block removed; watch header shows the same line via view json usageLimits/usageHold; tests added. Scope is limited to the task plus the needed view usage command and README note.
- 2026-12-06 05:44 review approved (round 1), merging
- 2026-12-06 05:44 PR https://github.com/assisrafael/agentic-software-factory/pull/214 labeled approved
- 2026-12-06 05:45 PR https://github.com/assisrafael/agentic-software-factory/pull/214 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 05:45 merged origin/main and pushed task/SBUX-0026-plan-usage-in-the-status-line to PR https://github.com/assisrafael/agentic-software-factory/pull/214; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/README.md changed on both sides; packages/core/src/tasks/fields.ts, packages/sf/src/ci-heal.ts, packages/sf/src/lib.ts, packages/sf/src/merge.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 05:45 dispatcher started reviewer for ad09f4e
- 2026-12-06 05:50 review approved (round 1), merging
- 2026-12-06 05:50 PR https://github.com/assisrafael/agentic-software-factory/pull/214 labeled approved
- 2026-12-06 05:50 PR https://github.com/assisrafael/agentic-software-factory/pull/214 (approved) merged into main on GitHub
- 2026-12-06 05:50 done: PR merged by the dispatcher
- 2026-12-06 05:50 removed worktree <worktree>

## Result

Plan usage now goes to $.ui.status from hooks/register.tsx (usageLine in hooks/shared.ts: '5h ███░░ 62% ↻1h20m · 7d ██░░░ 38% ↻3d0h', plus '⏸ usage hold until HH:MM UTC' while the limit holds agents; cleared with undefined when no reading). Overview's usage block removed. watch.mjs header shows the same line via view json (usageLimits, usageHold) and a new 'view usage' command the hook uses to store the reading. Checks: typecheck, lint, format:check, view tests and watch-parity tests (new watch test) pass; pnpm build done, dist committed. The full 'pnpm test' timed out here. 'claude plugin test' fails all 112 tests on the unchanged base too (host mismatch: Button plain / clock.every), so the new register.test.tsx tests (status text, clear, hold marker) could not run; usageLine was checked directly with node.

## Review

### Round 1 (2026-12-06 05:44) - reviewer run d51b6518

- **nit** `packages/sf/hooks/register.tsx:206` showUsage writes the reading to .dispatcher/usage.json only when the JSON changes (lastUsage), but readUsage ignores the file after 2h. A session whose reading is unchanged for over 2h (idle, same percent and resetsAt) leaves watch.mjs without the usage line while the status line still shows it. Re-store on a time basis (e.g. every 30 min) as well as on change.

- **nit** `packages/sf/src/watch.ts:123` usageLine and the reset formatting are copied into watch.ts from hooks/shared.ts (documented in both comments). Acceptable because watch.mjs cannot import the hooks folder, but the two can drift; the parity test only checks one fixed output.

- **info** New register.test.tsx tests (status text, clear, hold marker) could not be run here or by the builder (claude plugin test fails on the base). I checked them by reading only. The watch-parity test I ran passes (2/2); the hook and watch usageLine logic match.

**Verdict: approved** (9e6a147)

### Round 2 (2026-12-06 05:50) - reviewer run 5afab715

- **nit** `packages/sf/hooks/register.tsx:206` Still open from round 1: showUsage stores the reading in .dispatcher/usage.json only when the JSON changes, but readUsage ignores the file after 2h. A session with an unchanged reading for over 2h leaves watch.mjs without the usage line while the status line still shows it. Re-store on a time basis as well.

- **nit** `packages/sf/src/watch.ts:123` usageLine and the reset formatting are copied from hooks/shared.ts; the parity test checks one fixed output, so the copies can drift.

- **info** Round 2 is the merge of origin/main (CI heal diff scan, M10) into the branch; the merge touched only the README (one added paragraph on each side) and generated dist/. Checks: pnpm typecheck, lint, format:check, build:check clean; pnpm test 769/769 pass, including the new watch usage test. register.test.tsx (hooks) tests still cannot run here (claude plugin test fails on base), read only: status text, clear and hold marker match the acceptance criteria.

**Verdict: approved** (ad09f4e)
