---
id: SFM
status: done
priority: medium
change: 
merge: auto
---

# software-factory-meta

## Goal
This repo (not the plugin) has commands for meta analysis of how the factory is performing: they collect metrics so its success and quality can be evaluated.

## Change 2026-12-03: Meta analysis commands in a new package

### Goal
A new package `packages/meta` (outside the plugin) gives commands that report how well the factory performs, in four areas: delivery success, quality after merge, review quality, and cost and efficiency. Each command prints a markdown report in the terminal and the same numbers with `--json`, reads the factory's files and the repo's git and GitHub history without writing to them, and says which numbers it could not compute and why.

### Non-goals
- No change to the plugin's `metrics.mjs`, the dispatcher or what it records. A missing signal is reported as unavailable, and a later project can add the recording.
- No persisted snapshot history: trends use what `.dispatcher/events.jsonl` and git hold.
- No HTML report, charts or dashboard.
- No automatic action on the results (no pausing, no config changes).

### Milestones
1. **Package and data layer:** `packages/meta` with the repo's lint, format, typecheck and test tooling and built entry points; readers for `events.jsonl`, task files (through `@software-factory/core`) and git/`gh` (PRs, CI runs), with fixtures; a shared report and `--json` format that marks unavailable metrics. Depends on nothing.
2. **Delivery success report:** done, blocked and cancelled shares, first-pass approval, rework and CI-failure rates, lead time and queue time with trends by week and per project. Depends on 1.
3. **Cost and efficiency report:** tokens and wall time per task, per merged line and per merged PR, by model and effort, and the share spent on rework, conflicts and failed runs. Depends on 1.
4. **Quality after merge report:** per merged PR, whether `main` went red afterwards, whether it was reverted, and whether a later PR changed the same files soon after (a follow-up fix signal), with the four link signals of Decisions each reported separately and the window stated. Depends on 1.
5. **Review quality report:** findings and must-fix share per round, rounds to approval, and how often a reviewer-approved PR later needed a human fix or a revert. Depends on 1 and 4; severity detail depends on KGR-0007 (until then it reports rounds and verdicts only).
6. **Combined overview and documentation:** one `overview` command that summarizes the four reports with the main figures, plus a README for the package and a line in the root README. Depends on 2 to 5.

### Repos and stack
- Repo `.` (this monorepo), new folder `packages/meta`; TypeScript on Node with the same oxlint, oxfmt, `tsc` and `node --test` setup, and `@software-factory/core` for task parsing. Built entry points are committed like `packages/sf/dist` (the repo's git hooks rebuild them). Read-only access to the factory folder, `git` and `gh`.

### Decisions
- **All four question areas in scope:** delivery success, quality after merge, review quality, cost and efficiency (your answer), one report each, so each can be reviewed and used on its own.
- **New package, not scripts:** it gets the repo's checks and tests, and keeps the plugin free of analysis code.
- **Factory files plus git and gh:** quality after merge needs what happens to `main` and the PRs; no changes to the dispatcher.
- **Four link signals for quality after merge (your answer):** explicit revert commits naming the PR or commit; a later PR that touches at least one of the same files within a window; fix or regression wording in a later PR or commit that names the earlier PR number or task id; and red CI on `main` right after the merge. Each is reported on its own with its count and false-positive caveat, so a number never hides which heuristic produced it.
- **Window of 14 days, configurable:** the shared-files signal uses 14 days by default (a flag changes it) and the report always states the window used.
- **Node entry points only:** `node packages/meta/dist/<command>.mjs` from the factory folder, like `metrics.mjs`: reproducible and costs no tokens. No slash commands or pnpm scripts in this project.
- **Terminal and JSON only:** matches `metrics.mjs` and keeps the first version small.

### Open questions
- [x] Project name: renamed from `softare-factory-meta` to `software-factory-meta` (2026-12-03), before any task existed.
- [x] Linking a later fix or revert to a merged task: all four signals are used and reported separately, never merged into one score (see Decisions).
- [x] How to run the commands: node entry points only (see Decisions).
- 2026-12-03 13:10 change approved

## History
- 2026-12-03 13:10 planner started
- 2026-12-03 13:11 planner wrote 9 task(s) (SFM-0001-meta-package-scaffold .. SFM-0009-overview-command-and-docs); project paused: inspect the tasks, then `project resume SFM`
- 2026-12-03 13:27 status: active
- 2026-12-05 01:35 status: done
