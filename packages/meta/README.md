# @software-factory/meta

Read-only reports on how well the factory itself works: delivery, cost, quality after merge, review quality, and an overview of the four. Each file in `src/commands/*.ts` is bundled by `build.mjs` into `dist/<name>.mjs` (committed; `pnpm build:check` fails when it is stale) and runs with plain Node.

## Commands

Run from the factory folder (`examples/factory/`), or point at one with `--factory`:

```sh
node packages/meta/dist/<command>.mjs [--json] [--factory <folder>] [--window-days <n>]
```

| Command | Answers |
|---|---|
| `overview` | The headline figures of the four reports below, one section each. An area that fails shows its error as an unavailable metric and does not hide the others. |
| `delivery` | How reliably tasks are delivered: outcomes, first-pass approval, rework by reason, CI failures, lead and queue time, weekly trend, per project. |
| `cost` | What delivery spends: tokens, wall time and dollars (the `usage.cost_usd` of each run) per task, per project and per model, per merged line and PR, and the share spent on rework, conflicts and failed runs. A run without a recorded cost is shown as unavailable, never as $0, and left out of the sums. |
| `waits` | Where the dispatcher makes work wait, from the `cmd` and `pass` events (every git, gh, setup, fixup, check and build command is timed with its task and outcome; every pass with its start, end and free agent slots): longest passes, per pass and task the time spent behind other tasks' commands, commands by kind (p95, max), slowest commands, the longest time without a heartbeat, and the wait from an agent finishing to the next one starting, counted only while a task was eligible and an agent slot was free (median, p95, longest, the longest ones with their free slots and the task that waited; finishes before the first pass event are left out and counted). Needs a dispatcher restarted on the code that records them. |
| `quality` | Per merged PR, signs it was not good enough (four signals, below). |
| `review` | How well the reviewer works: verdicts and rounds, rounds to approval, first-round approvals, findings, must-fix share and severity per round (from the `## Review` sections of the task files), problems after approval. |

Flags:

- `--json`: print the report as JSON (same data, stable key order) instead of markdown.
- `--factory <folder>`: the factory folder. Default: `$FACTORY_CONTROL`, else the folder found from the bundle location.
- `--window-days <n>` (`quality`, `overview`; default 14): days after a merge in which a later PR touching the same files counts for the shared-files signal. A PR merged less than `n` days ago is evaluated against the PRs that followed so far and marked partial.
- `--help`: usage.

An unusable flag exits with code 2. Every metric that cannot be computed is printed as `unavailable` with its reason, and repeated in an "Unavailable" section; it is never shown as 0.

## Sources

- Task files and `config.yml` in the factory folder: statuses, projects, PR links, `rework_reason`.
- `.dispatcher/events.jsonl` in the factory folder: timestamps of eligible, builder start, review, done and CI events, and the token usage and duration of agent runs. Malformed lines are skipped and counted.
- `git log` and `gh pr list` / `gh run list` of the repo you run from (`quality`, the quality part of `review`). Without `gh` the PRs are read from git history only and CI is unavailable.

## Quality signals

The four signals are reported separately and never combined into a score. All are heuristics:

1. **Revert**: a later commit says it reverts the PR's commit. Caveat: a revert can be a product decision.
2. **Shared files**: another PR touching the same files merged within `--window-days`. A PR merged less than the window ago is not skipped: it is evaluated against the PRs that followed so far and marked partial ("followed for 3 of 14 days"); the share is over the evaluated PRs. Caveat: also catches normal follow-up work, hot files (lockfiles, indexes) and planned multi-step changes.
3. **Fix wording**: a later commit or PR with fix wording names this PR's number or task id. Caveat: matches words, not intent.
4. **Red CI on main**: the first CI run of a gating workflow on the merge commit failed. Gating workflows are listed in `config.yml` as `quality: gating_workflows: [CI]` (default `[CI]`) and stated in the report header; a red run of any other workflow (docs, dependabot) is shown on a separate informational line and never flags the PR. Caveat: flaky tests, outages and earlier breaks count too.

## Read-only

The commands only read the factory folder and run `git log`, `gh pr list` and `gh run list`. They write no file, no event and no task; `git status` is unchanged afterwards.

## Not available yet

These need data the plugin does not record; a later project can add it, and until then they show as unavailable:

- Findings per review round, must-fix share and severity (the review report needs structured review findings).
- Money cost (only tokens and wall time are recorded).
- Token usage for runs recorded before usage was logged, and merged line counts for tasks whose `done` event has none.
- Anything from `gh` when it is not installed or authenticated: PR-based quality signals and CI results.
