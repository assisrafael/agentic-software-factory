# Changelog

## 0.1.0 (unreleased until tagged)

First release of the `sf` plugin and the monorepo that publishes it.

### Plugin (`packages/sf`)

- Installable from the repo's marketplace: `/plugin install sf --marketplace assisrafael/agentic-software-factory`; the sidebar mod ships inside the plugin.
- `/sf:plugin:update` (`dispatch.mjs update-plugin`): reinstalls the plugin from the newest build of the branch the marketplace installs it from with the dispatcher paused and no agent running, then restarts it; `claude plugin update` alone does not refresh a copy whose version string is unchanged.
- Commands `/sf:<scope>:<action>`: `factory:init`, `factory:migrate`, `project:*` (new, plan, approve, pause, resume, done, cancel), `task:*` (add, cancel, done, resolve), `dispatcher:*` (start, stop, pause, resume, restart), `doctor` and `status`.
- Engine and agents (scout, planner, builder, reviewer, resolver) in TypeScript, bundled by esbuild into dependency-free `dist/*.mjs` (committed).
- Dispatcher: event-driven wake-ups, 1-minute poll default, overlap serialization with per-task and per-project override, merge conflict resolution on approved PRs in every merge mode, CI and PR signals, do-not-merge guard, human tasks (`assignee: human`, `check:`), handling of human PR feedback.
- Factory folder: format version, `/sf:factory:migrate`, refusal to run on an unsupported format, self-restart on a plugin version change.
- Repo resolution by name (`.repos/<name>`), GitHub URL or absolute path; one shared `.worktrees/`; the planner and init clone missing repos.
- Agents read the plugin's rules plus an optional `RULES.md` in the factory folder.
- Estimate: `dispatch.mjs eta [--project <id>] [--json]` gives a time and cost range for the pending work from the history of finished tasks, with confidence (`no data yet` below 3 finished tasks), waits on people and limits listed apart, budget stops and assumptions. The sidebar shows it per project in the Projects tab and combined next to the tasks counter in the Overview tab; the view data carries it too.
- Sidebar and status line: the status line now starts with the tasks left (`54/171 left`), then agent slots, counters, plan usage, memory and CPU, and drops the 5h usage first on a narrow terminal. The Overview tab is slimmer (Next, stage counters, status grid, projects table), and the Projects tab is a project explorer with the goal, milestones, cost, estimate, tasks by status and action buttons (Done and Cancel confirm).

- Factory folder sync: `control_sync` (`off` | `commit` | `push`) keeps the factory folder's own git history; `status` and the sidebar show the last sync time, and a conflict or failed push appears under NEEDS YOU.

### Issue import

- Issues carrying the `factory` label become `todo` tasks (`GH-<number>`) when `tracker.enabled: true`: only trusted authors (`tracker.authors`), a fenced `factory` block for `project`, `depends_on` and `touches`, and no rewrite after import. The factory mirrors the task status as an issue label, comments the pull request link and the result, and puts `Fixes #n` in the pull request body. Reads use an ETag, so an unchanged list costs no quota. See "Importing issues from GitHub" in `packages/sf/README.md` and [`docs/TRACKERS.md`](docs/TRACKERS.md).

### Gardener

- A gardener agent tidies one directory at a time on spare capacity: tools (`gardener.tools`: per-repo commands such as a linter, spell checker or dead-code finder) report findings, the agent fixes only those in small capped steps, a mechanical gate and the repo's own checks (`gardener.checks`, `gardener.coverage`) must pass, and one pull request is opened for review. Its memory is a per-directory tree hash; a pull request left open past `gardener.pr_timeout_days` is closed. Shown in `dispatch status` and the sidebar; `doctor` checks its settings. See [`docs/GARDENER.md`](docs/GARDENER.md).

### Forgejo

- A task whose repo is on a self-hosted Forgejo (17 or later, with Forgejo Actions) goes through the pull request cycle: clone, publish, labels and "WIP:" draft state, merge or close, checks with one re-run and the failing job's log, and reviews turned into rework. GitHub and Forgejo repos can share one factory.
- Hosts are declared under `forge.forgejo` (API and web address); the token is the login stored with `fj auth add-token`, and `doctor` checks each host. Agents are denied `fj` (best effort).
- Not on Forgejo: thread replies (one summary comment instead), issue import, CI healing, code scanning, and private API access for human task checks (a `git ls-remote` check does get the Forgejo token). See "Forgejo repositories" in `packages/sf/README.md`.

### Self-healing recoveries

- A task stuck in `review` on a rejected tip with no agent is sent back to `todo` as a counted rework round.
- Frozen box: a gap between passes longer than `dispatcher.freeze_gap_minutes` (default 30) extends running agents' time limits by the gap; a timeout that overlapped a gap is retried.
- Format-only CI failures (formatter diff only) get one free rework round with the diff, not counted in `ci.max_rounds`.
- `doctor` warns when a repo has a Rust project and `cargo` or `rustfmt` is missing.
- Warnings about an unreadable event archive are written once per file.
- Before a rework builder starts, the base branch is merged into the task's branch (locally, no push), so CI runs once on the final tree; a conflict goes to the resolver first and counts no round. Turn off with `recovery.sync_base_before_rework: false`.
- Optional weekly usage guard (`budget.weekly_usage_guard_pct`, default off) holds new medium and low priority agents while weekly plan usage is at or above it.

### Ideas

- Ideas: markdown files `ideas/I00001-<slug>.md` with the sections Summary, Decisions, Leaning, Rejected, Open questions and Analysis, and the statuses `open`, `discussing`, `parked`, `promoted` and `dropped`. The dispatcher ignores them.
- `dispatch.mjs idea add|list|show|set|park|drop|reopen|link` and the skills `/sf:idea:add`, `note`, `park`, `drop`, `reopen` and `promote` (plans a project seeded from the idea, then links the two).
- `lint` checks ideas; `status` and the sidebar show the open-idea count.
- Guide: `docs/IDEAS.md`.

### Auditor

- Audit tasks: `audit: <lens>` on a task with a repo runs a read-only **auditor** (new role, `sf-auditor` command, `auditor:` settings) instead of a builder. The `security`, `architecture` and `devops` lenses ship; a lens is one rules file.
- A finding's location is a file (with a line), a folder or the whole repo (no line); evidence is always required.
- Findings (severity, location, evidence, fix) are stored in the task's `## Findings` section; the reviewer validates each one (`confirmed` or `unverified`) before the task is done. Report only: no fix task is created.
- Shown in `status`, `task show`, the trace, the sidebar, notifications, metrics and cost; checked by `doctor` and `lint`; bounded by a timeout and the retry limit; covered by the smoke test.

### Monorepo

- `packages/core` (`@software-factory/core`): shared parsing, config and location library, bundled into the plugin.
- `packages/docs`: VitePress docs site generated from the READMEs, commands and config reference, published with GitHub Pages.
- Revamped documentation site at <https://assisrafael.github.io/agentic-software-factory/>: an end-to-end tutorial, concept and command pages, captured real command output from the sample factory, content tests for the hand-written pages and a link check; the root README points to it.
- `examples/factory`: neutral sample factory with the sample-app projects. The projects that built the factory itself were moved out as finished history into the control repository.
- CI: type check, lint, format, tests, `dist/` freshness, plugin validation, smoke test and clean-workspace install test.
- Docs checks on pull requests (informational, not required statuses): docs build, internal link check (external links are not checked), markdown lint and spell check, plus a one-time retry of a failed Pages deploy on `main`. Each one and its local command is listed in `packages/docs/README.md`. Every workflow action is pinned to a full commit SHA.
