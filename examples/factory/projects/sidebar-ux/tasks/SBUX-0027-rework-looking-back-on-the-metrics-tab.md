---
status: done
repo: .
depends_on: [SBUX-0025-sidebar-tabs-overview-projects-metrics]
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/test/view.test.ts]
started: 2026-12-06 15:22
updated: 2026-12-06 15:26
branch: task/SBUX-0027-rework-looking-back-on-the-metrics-tab
base_sha: 9afa6959fbb57086be3b102c3404482f00ab1d1b
nudged: 
blocked_reason: 
blocked_detail: 
pr: https://github.com/assisrafael/agentic-software-factory/pull/218
ci_seen: a01442f05afe1b6723a53e8ce9c966ce11d67cf3
ci_state: green
review_verdict: approved
reviewed_sha: a01442f05afe1b6723a53e8ce9c966ce11d67cf3
rework_round: 1
rework_reason: ci
conflict_round: 1
ci_rerun_sha: 8d7bb609efdffb693b72de3ae46a67f42677f6a0
ci_rerun_at: 1796570541191
ci_heal_reruns: 0
ci_round: 1
done_via: merged_by_dispatcher
---

# Rework "Looking back" on the Metrics tab

## Goal
"Looking back" shows what the factory actually has: no padding weeks, readable rows and comparable cost bars.

## Details
Today (SBUX-0021) it always shows the last 4 weeks and a 12-bucket sparkline per project. With a young event log (all events in one week) it reads as three zero rows and `▁▁▁▁▁▁▁▁▁▁▁█` lines, each bar scaled to its own project's maximum.
- **Weeks:** show only weeks from the first event onward, labelled `Week of 11-30` (the Monday); drop leading empty weeks. The summary uses `weeklySummary` in `src/view.ts`.
- **Short history:** with fewer than 3 weeks of events show one row per day (from the `perDay` cost data and the `done` events) instead of per week.
- **Cost per project:** one row per project with spend: `FHD $27.87 ▁▂▃▅`, the total beside the bar; bars share one maximum across projects so they compare; projects with $0 are left out; the bar covers only the periods shown.
- **Labels:** the first-pass rate reads `first-pass 79%`; a one-line legend says the bars are dollars per week (or per day).
Out of scope: the tab layout itself (SBUX-0025), `watch.mjs` parity.

## Acceptance criteria
- With events in a single week the section shows one week row, no zero rows and no flat sparkline of 11 empty buckets.
- With fewer than 3 weeks of events it shows days; with more it shows weeks, up to 4.
- Each project row shows its total dollars, bars use a shared maximum, and $0 projects are omitted.
- Rows are labelled as above and fit the sidebar width.
- Existing tests pass; new ones cover the empty-week trimming, the day/week switch and the shared scale.

## Implementation notes
src/view.ts: `weeklySummary` (~line 700) and the `WeeklyTrend` shape. hooks/register.tsx: the "Looking back" block (~line 1100), which will live in the Metrics tab component after SBUX-0025.

## Log

- 2026-12-06 06:26 dispatcher started builder in <worktree>
- 2026-12-06 10:43 builder ended ok without calling `sf-builder result` or `blocked`; resumed it once
- 2026-12-06 10:43 blocked: Implementation is written in the worktree but NOT committed, and the full test run never finished (session ended). Done: src/view.ts weeklySummary trims leading empty weeks and adds days/costPerProjectDay; hooks/MetricsTab.tsx shows 'Week of MM-DD' rows or per-day rows (<3 weeks), per-project total + shared-max bars, first-pass NN%, a legend, and omits $0 projects; view.test.ts and register.test.tsx updated. typecheck and lint passed; tests, format check and pnpm build (dist/) are unverified. Needs a rerun to commit, build and test.
- 2026-12-06 10:48 retried by a person
- 2026-12-06 10:48 dispatcher started builder in <worktree>
- 2026-12-06 10:53 dispatcher pushed task/SBUX-0027-rework-looking-back-on-the-metrics-tab and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/218
- 2026-12-06 10:55 dispatcher started reviewer for ffb2689
- 2026-12-06 10:56 Checked the diff against the task. Trimming, day/week switch, shared max and $0 omission work as specified; CI was green. Blocker is row width at the 46-col sidebar. No new blocking commands; watch.ts is unchanged and still works with the trimmed weeks.
- 2026-12-06 10:56 review requested changes, sent back for rework round 1 of 2
- 2026-12-06 10:56 dispatcher started builder in <worktree>
- 2026-12-06 11:13 dispatcher started reviewer for 94e5f26
- 2026-12-06 11:13 Round 2: round-1 must-fix fixed (week row is now two lines, 40 chars max for typical numbers, asserted at <=46); README synced, day rows only for done/cost events, optional row fields. Scope stays in the touched files plus dist. No new blocking commands.
- 2026-12-06 11:13 review approved (round 2), merging
- 2026-12-06 11:13 PR https://github.com/assisrafael/agentic-software-factory/pull/218 labeled approved
- 2026-12-06 11:13 merged main cleanly and pushed task/SBUX-0027-rework-looking-back-on-the-metrics-tab to PR https://github.com/assisrafael/agentic-software-factory/pull/218; packages/sf/README.md, packages/sf/hooks/register.test.tsx changed on both sides; packages/core/src/config/defaults.ts, packages/core/src/config/load.ts, packages/core/src/config/types.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 11:13 dispatcher started reviewer for e982fb0
- 2026-12-06 11:18 Round 3: only the merge of main changed things since round 2 (config settings, no overlap with the metrics code). typecheck, lint, format:check, build:check and pnpm test (771 tests) all pass. Acceptance criteria met; no new blocking commands.
- 2026-12-06 11:18 reviewer ended without a verdict (log: <factory>/.dispatcher/logs/SBUX-0027-rework-looking-back-on-the-metrics-tab.review.log); not retrying, you decide
- 2026-12-06 15:14 review re-queued by a person
- 2026-12-06 15:14 dispatcher started reviewer for e982fb0
- 2026-12-06 15:14 Round 4: tip e982fb0 is unchanged since round 3. Against the merge-base with main the diff is only view.ts, MetricsTab.tsx, tests, README and dist (the OverviewTab/register.tsx/config changes in the base diff come from merged main). Acceptance criteria met; no new blocking commands. origin/main has moved on (lib/merge splits, lanes), so a rebase may be needed before merge.
- 2026-12-06 15:14 review approved (round 2), merging
- 2026-12-06 15:14 PR https://github.com/assisrafael/agentic-software-factory/pull/218 labeled approved
- 2026-12-06 15:15 PR https://github.com/assisrafael/agentic-software-factory/pull/218 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 15:15 merging the base branch conflicted in packages/sf/dist/.src-hash, packages/sf/hooks/register.test.tsx; started a resolver (round 1 of 5)
- 2026-12-06 15:20 register.test.tsx: kept our reworked Looking-back assertions (main only tweaked the old 46-col assertions that our rewrite replaces); dist/.src-hash: took ours then regenerated dist with pnpm build. typecheck, lint, 791 tests pass.
- 2026-12-06 15:20 conflicts resolved at 8d7bb60; the new tip gets a new review
- 2026-12-06 15:20 pushed task/SBUX-0027-rework-looking-back-on-the-metrics-tab to PR https://github.com/assisrafael/agentic-software-factory/pull/218
- 2026-12-06 15:20 pushed task/SBUX-0027-rework-looking-back-on-the-metrics-tab: GitHub had e982fb0, the tip is 8d7bb60
- 2026-12-06 15:22 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/218 (checks); sent back for CI round 1 of 3, no review
- 2026-12-06 15:22 dispatcher started builder in <worktree>
- 2026-12-06 15:25 dispatcher started reviewer for a01442f
- 2026-12-06 15:25 Round 6: only a01442f is new since the last review (MetricsTab spark: a nonzero value never uses the lowest bar), which fixes the failing 3+ weeks Metrics test; CI is green on this tip. The rest is the merge of main. Acceptance criteria met; no new blocking commands.
- 2026-12-06 15:25 review approved (round 2), merging
- 2026-12-06 15:25 PR https://github.com/assisrafael/agentic-software-factory/pull/218 labeled approved
- 2026-12-06 15:26 PR https://github.com/assisrafael/agentic-software-factory/pull/218 (approved) merged into main on GitHub
- 2026-12-06 15:26 done: PR merged by the dispatcher
- 2026-12-06 15:26 removed worktree <worktree>

## Result

CI failure was the 3+ weeks Metrics test: a project with 1/8 of the max cost rendered as ▁ instead of ▂. The spark bar now never uses the lowest level for a nonzero value. Sidebar mod tests 29/29, lint, format:check, typecheck pass. Round-4 nit (day row order) left open.

## Review

### Round 1 (2026-12-06 10:56) - reviewer run 763c91fd

- **must-fix** `packages/sf/hooks/MetricsTab.tsx:85` Week rows do not fit the sidebar width (acceptance: 'Rows are labelled as above and fit the sidebar width'). The default body width is 46 (WIDTH in register.tsx) and fit() truncates beyond it. The row 'Week of 11-30 4 done · 3 merged · $12.50 · first-pass 75%' is 57 chars and renders as 'Week of 11-30 4 done · 3 merged · $12.50 · fi…', so the new 'first-pass NN%' label is cut off. Larger numbers make it worse (61 chars). The test only passes because mount uses a wide width. Shorten the row (e.g. drop 'merged', or split over two lines) and assert the rendered text at width 46.

- **nit** `packages/sf/README.md:254` README 'Looking back' bullet is stale: it still says 'the last four calendar weeks' and 'a sparkline of weekly cost over the last 12 weeks'. The behaviour now is: weeks from the first event only, per-day rows under 3 weeks, per-project total with shared-max bars, $0 projects omitted. packages/sf/CLAUDE.md asks to keep the README in sync.

- **nit** `packages/sf/src/view.ts:859` dayMap gets an entry for every event, not only done or cost events, so a day with only e.g. started/sent_back events shows as a '12-03 0 done · $0.00' row (the updated view test even expects such a day). This is the kind of zero row the task wants gone; create the day entry only for done events or events with cost.

- **nit** `packages/sf/hooks/MetricsTab.tsx:48` Row model uses -1 sentinels (merged: -1, rate: -1) to mean 'not shown'; optional fields would be clearer. Week rows also print 'first-pass 0%' when done is 0 but cost exists.

**Verdict: changes_requested** (ffb2689)

### Round 2 (2026-12-06 11:13) - reviewer run 82d00d75

- **nit** `packages/sf/src/view.ts:866` A cost event with cost_usd 0 still creates a day entry, so a day with only zero-cost usage would show '12-03 0 done · $0.00'. Rare; filter on d > 0 if it matters.

**Verdict: approved** (94e5f26)

### Round 3 (2026-12-06 11:18) - reviewer run a135e6b5

- **nit** `packages/sf/hooks/MetricsTab.tsx:48` Week rows are listed newest first (reversed), but day rows are oldest first (days come sorted ascending, not reversed), so the order flips when the history crosses 3 weeks. Reverse the day rows too, or state the order in the legend.

**Verdict: approved** (e982fb0)

### Round 4 (2026-12-06 15:14) - reviewer run 751d8fe6

- **nit** `packages/sf/hooks/MetricsTab.tsx:48` Still open from round 3: week rows are newest first (.reverse()) but day rows are oldest first, so the order flips when history crosses 3 weeks. Reverse the day rows or say the order in the legend.

**Verdict: approved** (e982fb0)

### Round 5 (2026-12-06 15:22) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/218). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Sidebar mod tests
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47666276450/job/146134873126
  log:
  > (pass) the overlay renders what a waiting task waits for [55.30ms]
  > (pass) the overlay renders the last review findings and the runs [54.75ms]
  > (pass) the overlay tolerates facts without review or runs [52.24ms]
  > (pass) an error from the view is shown [51.61ms]
  > (pass) sf-dispatcher-sidebar closes the open sidebar and opens it again [38.43ms]
  > (pass) sf-dispatcher-reset returns the sidebar to the Overview tab [65.20ms]
  > (pass) an item that disappears is said so, not failed [58.00ms]
  > (pass) plan-usage reset countdowns switch to days from 24 hours [56.32ms]
  > (pass) plan usage is the status line: both windows, a hold marker, cleared with no reading; not in the sidebar [42.96ms]
  > (pass) the status line is cleared with no usage reading and carries no hold marker without a hold [47.33ms]
  > (pass) log lines show [time-or-date task-id] with short PR links and a task button [51.67ms]
  > (pass) a running dispatcher shows Pause and Stop, no Start, and no hotkeys [53.22ms]
  > (pass) a stopped dispatcher shows only Start [40.46ms]
  > (pass) the first click on Stop asks to confirm and does not stop; the second stops [62.39ms]
  > (pass) closed projects appear only after the toggle [62.26ms]
  > (pass) the project overlay shows the buttons of its status; one click confirms, two run, a refusal shows [59.93ms]
  > (pass) held PRs: listed with CI, verdict and why; MERGE confirms before acting; queued is shown [55.28ms]
  > (pass) held PRs: a refusal is shown and MERGE stays [59.21ms]
  > (pass) toasts: a new blocked task, finished review and human task each show one toast; a repeat does not [825.79ms]
  > (pass) alerts: a re-reviewed task shows one entry with the latest verdict and an age; Clear empties the list [354.86ms]
  > (pass) the cost section shows dollars per project, recent days and a bar against max_usd, warning near the limit [50.44ms]
  > (fail) looking back with 3+ weeks shows week rows and shared-scale cost bars; $0 projects are left out [41.47ms]
  >   AssertionError: expect(received).toBeDefined()
  >   
  >   Expected: defined
  >   Received: undefined
  >   
  >   the engine reported:
  >     test's clock.every hook: test: result: not plain data: The object can not be cloned.
  >     sf: $.clock.every refused: result: not plain data: The object can not be cloned.
  > (pass) looking back with fewer than 3 weeks shows one row per day [47.25ms]
  > (pass) attention: grouped per action, entry click opens the task, badge counts folded and unfolded [46.81ms]
  > (pass) the project overlay has a button per priority and merge value, marks the current, confirms, shows a refusal [65.39ms]
  > (pass) the task overlay has merge buttons only, confirmed before acting [49.33ms]
  > (pass) tabs: Overview is first, one tab shows only its sections, the count stays on the Overview label, the selection survives a poll [62.28ms]
  > 
  >  28 pass
  >  1 fail
  > Ran 29 tests across 1 file. [2.87s]
  > ##[error]Process completed with exit code 1.

### Round 6 (2026-12-06 15:25) - reviewer run 27e6db16

- **nit** `packages/sf/hooks/MetricsTab.tsx:48` Still open from rounds 3-4: week rows are newest first (.reverse()) but day rows are oldest first, so the order flips when history crosses 3 weeks. Reverse the day rows or say the order in the legend.

**Verdict: approved** (a01442f)
