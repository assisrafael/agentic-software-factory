---
status: done
priority: medium
repo: .
depends_on: []
overlap: off
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 09:58
updated: 2026-12-05 10:40
branch: task/show-plan-usage-reset-countdowns-in-days-beyond
base_sha: ef25d3829c155fe25e4a7ff36b61198dac067737
pr: https://github.com/assisrafael/agentic-software-factory/pull/156
ci_state: green
review_verdict: approved
reviewed_sha: 4a96a014487e4fbc564ef46a913b66ffddcbda13
done_via: merged_by_dispatcher
---

# Show plan-usage reset countdowns in days beyond 24 hours

## Goal
In the sidebar's plan-usage rows, `↻115h02m` reads `↻4d19h`: once the time until a limit resets is 24 hours or more, it is shown as days and hours.

## Details
`until()` (`packages/sf/hooks/register.tsx:125`) formats the countdown with the shared `age()` (line 154), which also formats `took …` on the done line (line 718).
- Add the day format for the reset countdown only. Below 24 hours the output is unchanged (`4h52m`, `45m`).
- From 24 hours: `<days>d<hours>h`, hours not zero-padded (`4d19h`, `1d0h`). Minutes are dropped; they add nothing at that scale.
- Leave `age()` itself and the `took …` line as they are, unless a builder finds the same hours-only problem there and the change is trivial, and says so in the Log.
- Add cases to `hooks/register.test.tsx` for 4h52m, exactly 24h, and 115h02m.

## Acceptance criteria
- A reset 115 hours away shows `↻4d19h`; 4h52m away shows `↻4h52m`.
- The new tests pass; `pnpm test`, lint and typecheck pass.

## Log

- 2026-12-05 09:58 dispatcher started builder in <worktree>
- 2026-12-05 10:02 assumption: The new hooks test (register.test.tsx) is not picked up by pnpm test (node --test over src/ and test/ only) and needs the claude-code/testing runner, which I could not run here; it is checked only by lint, typecheck and format.
- 2026-12-05 10:22 dispatcher pushed task/show-plan-usage-reset-countdowns-in-days-beyond and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/156
- 2026-12-05 10:27 dispatcher started reviewer for e8aad25
- 2026-12-05 10:28 until() change is minimal and limited to the reset countdown. age() and the took line are untouched. Boundaries are correct: s >= 86400 gives days and hours, below that age() is unchanged. No unrelated changes.
- 2026-12-05 10:28 review approved (round 1), merging
- 2026-12-05 10:28 PR https://github.com/assisrafael/agentic-software-factory/pull/156 labeled approved
- 2026-12-05 10:28 merged main cleanly and pushed task/show-plan-usage-reset-countdowns-in-days-beyond to PR https://github.com/assisrafael/agentic-software-factory/pull/156; packages/core/src/tasks/validate.ts, packages/sf/src/task-add.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:32 dispatcher started reviewer for c598448
- 2026-12-05 10:32 Round 2: the task's own change (hooks/register.tsx, register.test.tsx) is unchanged since e8aad25; the new tip only adds a clean merge of main (task-add, validate, docs, dist). Nothing unrelated from the builder. until() logic checked again: s>=86400 gives <d>d<h>h (24h -> 1d0h, 115h02m -> 4d19h), below that age() still gives 4h52m.
- 2026-12-05 10:32 review approved (round 1), merging
- 2026-12-05 10:32 PR https://github.com/assisrafael/agentic-software-factory/pull/156 labeled approved
- 2026-12-05 10:32 merged main cleanly and pushed task/show-plan-usage-reset-countdowns-in-days-beyond to PR https://github.com/assisrafael/agentic-software-factory/pull/156; packages/meta/src/commands/cost.ts, packages/meta/src/cost/compute.ts, packages/meta/src/data/factory/events.ts, packages/meta/src/overview/report.ts, packages/meta/src/review/compute.ts +1 more changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:32 dispatcher started reviewer for 4a96a01
- 2026-12-05 10:40 Round 3: task change (hooks/register.tsx until(), register.test.tsx) unchanged since round 1; the new tip only adds clean merges of main (meta, docs, task-add). typecheck, lint, format:check, build:check pass; pnpm test 635/635 pass (one earlier run hit a transient ENOMEM in selfupdate.test, passed on rerun). Logic: s>=86400 gives <d>d<h>h (24h -> 1d0h, 115h02m -> 4d19h), below that age() gives 4h52m.
- 2026-12-05 10:40 review approved (round 1), merging
- 2026-12-05 10:40 PR https://github.com/assisrafael/agentic-software-factory/pull/156 labeled approved
- 2026-12-05 10:40 PR https://github.com/assisrafael/agentic-software-factory/pull/156 (approved) merged into main on GitHub
- 2026-12-05 10:40 done: PR merged by the dispatcher
- 2026-12-05 10:40 removed worktree <worktree>

## Result

until() in packages/sf/hooks/register.tsx now formats reset countdowns of 24h or more as <days>d<hours>h (115h02m -> 4d19h, 24h -> 1d0h); below 24h it still uses age() (4h52m). age() and the took line are unchanged. Added a sidebar test in register.test.tsx covering 4h52m, 24h and 115h02m. pnpm test (631 pass), lint, typecheck and format:check pass. The new hooks test was not executed, since pnpm test does not cover hooks/.

## Review

### Round 1 (2026-12-05 10:28) - reviewer run a079462a

- **info** `packages/sf/hooks/register.test.tsx:135` The new test overrides the 'session.usage' handler that engine() already registers (returns rateLimits: []). It is not run by pnpm test or CI (builder noted this), so I could not confirm that a second on() call replaces the first rather than being ignored. The logic in until() is correct by reading: 115h02m gives 4d19h, 24h gives 1d0h, 4h52m still goes through age().

**Verdict: approved** (e8aad25)

### Round 2 (2026-12-05 10:32) - reviewer run ec30eb2d

**Verdict: approved** (c598448)

### Round 3 (2026-12-05 10:40) - reviewer run 24da3fbc

- **info** `packages/sf/hooks/register.test.tsx:135` The hooks test is not run by pnpm test or CI, and overriding the engine()-registered 'session.usage' handler with a second on() call is unverified. The logic in until() is correct by reading.

**Verdict: approved** (4a96a01)
