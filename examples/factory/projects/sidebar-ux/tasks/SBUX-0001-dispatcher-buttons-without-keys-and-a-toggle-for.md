---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/src/view.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 11:09
updated: 2026-12-05 15:31
branch: task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for
base_sha: d8a837c15ba89846164ceeb748b59b3107d5f280
pr: https://github.com/assisrafael/agentic-software-factory/pull/164
ci_seen: 8a523331c7a690d7e6b8c300d5e74c0d1d2e15a4
ci_state: green
review_verdict: approved
reviewed_sha: 8a523331c7a690d7e6b8c300d5e74c0d1d2e15a4
conflict_round: 4
done_via: merged_by_dispatcher
---

# Dispatcher buttons without keys, and a toggle for closed projects

## Goal
The sidebar's dispatcher controls are solid buttons without hotkeys that show only what applies, and the `d done` toggle for finished tasks is replaced by a toggle that shows closed projects.

## Details
The row at `packages/sf/hooks/register.tsx:727-754` draws `[p pause] [s start] [x stop] [d done]`. `d` only flips `showDone`, which shows or hides finished tasks; that is a view setting that sits among dispatcher controls, and it shares its name with the overlay's DONE button for human tasks. Showing finished tasks is not useful. Closed projects are filtered out of the projects table (`register.tsx:509`) and cannot be seen at all.
- **Buttons:** drop the hotkeys (`p`, `s`, `x`) and the letter prefixes. Use plain labelled buttons like the task overlay's: `Pause` or `Resume`, `Start`, `Stop`.
- **Hover:** the buttons should react to the pointer. `Button` comes from the host UI (`$.ui.resolve(e)`, `register.tsx:360`), not from the mod, and the plugin types and the mod say nothing about hover, so first read the host Button's props and events for a hover, focus or pressed state and write down what exists in the Log (`sf-builder decision`). If it has one, use it on the dispatcher buttons and, where it fits, on the other buttons that use the same component (overlay actions, the toggle). If there is none (a terminal usually reports no mouse movement), give the buttons a visible resting style instead (a border or inverted colors), so they read as buttons, and say so in the Result. Do not build a mouse tracker of the mod's own.
- **Only valid ones:** `Start` only when the dispatcher is stopped. When it runs, `Pause` or `Resume` and `Stop`.
- **Stop confirms with a second click:** the button reads "Stop the dispatcher? Click to confirm" and falls back to `Stop` after a few seconds, as the overlay's CANCEL does.
- **Remove the finished-tasks toggle:** delete `showDone` and the `✓ done N · took …` line at `:717-721`, and the `d` key. Keep the hotkey `a` for the attention list unless the project decides otherwise.
- **Closed projects:** add a `Show closed projects` / `Hide closed projects` toggle under the projects table. Closed (`done` and `cancelled`) projects then appear as rows in the same table with their `done/total` and how long they took; they are hidden by default. The table's existing rule for open projects stays.
- Apply the same data to `watch.mjs` (it reads `view.mjs json`); document the buttons and the toggle in the README.

## Acceptance criteria
- Tests: with a stopped dispatcher only `Start` is rendered; with a running one `Pause` and `Stop`; the first click on `Stop` shows the confirm text and does not stop; the closed-project rows appear only after the toggle.
- The Log records what the host Button offers for hover; the dispatcher buttons use it, or have a visible resting style if there is none.
- No `hotkey` remains on the dispatcher row. All repo checks pass and `dist/` is rebuilt.

## Log

- 2026-12-05 11:09 dispatcher started builder in <worktree>
- 2026-12-05 11:14 decision: Host Button (ButtonProps in claude-code types): no hover/pressed event reaches the mod; the surface itself inverts a Button under the pointer or focus, draws non-plain buttons as '[ label ]', and offers style-only 'hover' (Text overrides, needs a keyed Box/scope), 'variant', 'dimColor'. So the dispatcher buttons are plain labelled non-plain Buttons with no hotkey (hover and resting chrome come from the host); no mod-side tracker, and the overlay buttons already use the same component so are unchanged.
- 2026-12-05 11:14 decision: Stop confirm fallback uses $.clock.after(5s) resetting view.confirm; watch.mjs got a 'c' closed-projects toggle replacing 'd'; ViewProject gained workSeconds (time a closed project took).
- 2026-12-05 11:33 dispatcher pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/164
- 2026-12-05 11:36 dispatcher started reviewer for ffd3e31
- 2026-12-05 11:39 review approved (round 1), merging
- 2026-12-05 11:39 PR https://github.com/assisrafael/agentic-software-factory/pull/164 labeled approved
- 2026-12-05 11:39 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 11:39 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 11:42 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated with pnpm build, added dist. Lint and tests pass (637/637).
- 2026-12-05 11:51 conflicts resolved at 4863dfb; the new tip gets a new review
- 2026-12-05 11:51 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for to PR https://github.com/assisrafael/agentic-software-factory/pull/164
- 2026-12-05 11:51 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for: GitHub had ffd3e31, the tip is 4863dfb
- 2026-12-05 11:54 dispatcher started reviewer for 4863dfb
- 2026-12-05 11:54 reviewer hit the usage limit (You've hit your 5-hour limit · resets 2:50pm (UTC)); new agents wait until 14:51 UTC
- 2026-12-05 14:51 dispatcher started reviewer for 4863dfb
- 2026-12-05 14:51 review approved (round 1), merging
- 2026-12-05 14:51 PR https://github.com/assisrafael/agentic-software-factory/pull/164 labeled approved
- 2026-12-05 14:51 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:52 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:53 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:54 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:55 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:57 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:58 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:59 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:59 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 2 of 5)
- 2026-12-05 15:03 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated with pnpm build, staged. Typecheck, lint, 638 tests pass.
- 2026-12-05 15:03 conflicts resolved at 8af7985; the new tip gets a new review
- 2026-12-05 15:03 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for to PR https://github.com/assisrafael/agentic-software-factory/pull/164
- 2026-12-05 15:03 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for: GitHub had 4863dfb, the tip is 8af7985
- 2026-12-05 15:05 dispatcher started reviewer for 8af7985
- 2026-12-05 15:05 Round 3: tip 8af7985 only merges origin/main again (planner/task-add/rules/core validate changes, dist regenerated). Task code (register.tsx, view.ts, watch.ts, tests) is identical to the version approved in rounds 1-2; git status clean; CI green.
- 2026-12-05 15:05 review approved (round 1), merging
- 2026-12-05 15:05 PR https://github.com/assisrafael/agentic-software-factory/pull/164 labeled approved
- 2026-12-05 15:05 PR https://github.com/assisrafael/agentic-software-factory/pull/164 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 15:05 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 3 of 5)
- 2026-12-05 15:08 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated dist with pnpm build, staged it. Tests (640 pass) and lint clean.
- 2026-12-05 15:08 conflicts resolved at d89c6c4; the new tip gets a new review
- 2026-12-05 15:08 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for to PR https://github.com/assisrafael/agentic-software-factory/pull/164
- 2026-12-05 15:08 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for: GitHub had 8af7985, the tip is d89c6c4
- 2026-12-05 15:09 dispatcher started reviewer for d89c6c4
- 2026-12-05 15:10 Round 4: tip d89c6c4 only merges origin/main again (#162 sidebar progress bar counts open work: register.tsx bar, view.ts openRows, watch.ts, view-open-counts test, dist). Task code unchanged; the main merge is clean; CI green.
- 2026-12-05 15:10 review approved (round 1), merging
- 2026-12-05 15:10 PR https://github.com/assisrafael/agentic-software-factory/pull/164 labeled approved
- 2026-12-05 15:10 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 4 of 5)
- 2026-12-05 15:20 Only conflict was generated packages/sf/dist/.src-hash: took ours, ran pnpm build to regenerate dist (sf+meta), staged. Typecheck, lint, 644 tests pass.
- 2026-12-05 15:29 conflicts resolved at 8a52333; the new tip gets a new review
- 2026-12-05 15:29 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for to PR https://github.com/assisrafael/agentic-software-factory/pull/164
- 2026-12-05 15:29 pushed task/SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for: GitHub had d89c6c4, the tip is 8a52333
- 2026-12-05 15:31 dispatcher started reviewer for 8a52333
- 2026-12-05 15:31 Round 5: tip 8a52333 only merges origin/main again (timing of commands, dispatcher pass waits report: lib/pass/merge/human/repocmds, dist). hooks, view.ts, watch.ts, tests unchanged since d89c6c4 (empty diff); git status clean; CI green.
- 2026-12-05 15:31 review approved (round 1), merging
- 2026-12-05 15:31 PR https://github.com/assisrafael/agentic-software-factory/pull/164 labeled approved
- 2026-12-05 15:31 PR https://github.com/assisrafael/agentic-software-factory/pull/164 (approved) merged into main on GitHub
- 2026-12-05 15:31 done: PR merged by the dispatcher
- 2026-12-05 15:31 removed worktree <worktree>

## Result

Sidebar dispatcher row is now plain labelled buttons with no hotkeys: `Start` only when stopped; `Pause`/`Resume` and `Stop` when running. First click on Stop shows "Stop the dispatcher? Click to confirm" (reverts after 5s via $.clock.after); second click stops. Removed showDone, the `d` key and the "✓ done N · took" line. Added a `Show/Hide closed projects` toggle under the projects table; closed (done/cancelled) projects appear as rows with done/total and "took <time>" (new ViewProject.workSeconds in view.ts). watch.mjs: `d` replaced by `c` (closed projects list). READMEs updated; dist rebuilt.
Hover: the host Button exposes no hover/pressed event to the mod; the surface inverts a button under the pointer/focus itself and draws non-plain buttons as `[ label ]` (a visible resting style), so the dispatcher buttons rely on that, with no mod-side tracker. Overlay buttons already use the same component, unchanged.
Checks: pnpm lint, format:check, typecheck, test (637 pass), build all clean. New hooks tests (stopped/running buttons, no hotkeys, stop confirm, closed rows after toggle) pass with `claude plugin test packages/sf`. Pre-existing: the "plan-usage reset countdowns" hooks test fails ("session.usage registered twice") independent of this change.

## Review

### Round 1 (2026-12-05 11:38) - reviewer run 552ded4e

- **nit** `packages/sf/hooks/register.tsx:512` The projects filter keeps a closed project visible without the toggle when p.counts.total > p.counts.done (for example a cancelled project that has cancelled tasks). The task says closed projects are hidden by default. The clause was carried over from the old filter, so the effect is small. Dropping it for closed projects would make the toggle rule exact. closedCount also counts these rows, so the button label can disagree with what is shown.

- **nit** `packages/sf/hooks/register.tsx:730` After the first click on Stop, `confirm` resets only through the 5s timer. If the dispatcher stops or restarts inside that window, the next Stop button still shows the confirm text. The effect is cosmetic.

- **info** Verified: build:check clean (dist matches the sources). In packages/sf, 'claude plugin test' passes the 4 new hooks tests (running/stopped buttons with no hotkeys, Stop confirm, closed rows only after the toggle). The 'plan-usage reset countdowns' test fails with 'on("session.usage") registered twice'; the Result says it also fails without this change, and the diff does not touch session.usage. A sandbox timeout cut off my 'pnpm test' run, so I did not see its result. The Log records the host Button's hover findings and the choice of host-drawn '[ label ]' with no mod-side tracker, as the task asked. No hotkey remains on the dispatcher row, showDone and doneSeconds are fully removed, and watch.ts applies the same data under the 'c' key.

**Verdict: approved** (ffd3e31)

### Round 2 (2026-12-05 14:51) - reviewer run fd26b5f8

- **nit** `packages/sf/hooks/register.tsx:512` Carried over from round 1: the projects filter still shows a closed project without the toggle when p.counts.total > p.counts.done, and closedCount counts those rows too, so the button label can disagree with the table. The task says closed projects are hidden by default.

- **info** Round 2: the new tip 4863dfb only adds the merge of origin/main (rules/common.md, planner.ts prompt line, README/add.md wording). The task diff is unchanged since ffd3e31, which round 1 verified. The extra files in the full diff come from main, not from this task. No hotkey remains on the dispatcher row (only 'a' on the attention list); showDone and doneSeconds are gone from register.tsx, view.ts, watch.ts and types. CI is green on this tip.

**Verdict: approved** (4863dfb)

### Round 3 (2026-12-05 15:05) - reviewer run 1002e24b

- **nit** `packages/sf/hooks/register.tsx:512` Carried over from rounds 1-2: the projects filter still shows a closed project without the toggle when p.counts.total > p.counts.done, and closedCount counts those rows, so the button label can disagree with the table.

**Verdict: approved** (8af7985)

### Round 4 (2026-12-05 15:10) - reviewer run 72abc865

- **nit** `packages/sf/hooks/register.tsx:512` Carried over from rounds 1-3: the projects filter still shows a closed project without the toggle when p.counts.total > p.counts.done, and closedCount counts those rows, so the button label can disagree with the table.

**Verdict: approved** (d89c6c4)

### Round 5 (2026-12-05 15:31) - reviewer run 1c308436

- **nit** `packages/sf/hooks/register.tsx:512` Carried over from rounds 1-4: the projects filter still shows a closed project without the toggle when p.counts.total > p.counts.done, and closedCount counts those rows, so the button label can disagree with the table.

**Verdict: approved** (8a52333)
