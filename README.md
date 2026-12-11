# agentic-software-factory

A pool of tasks and projects written in markdown and built by background Claude agents, scheduled by a plain, dependency-free Node dispatcher. It ships as one Claude Code plugin, `sf`.

Documentation: <https://assisrafael.github.io/agentic-software-factory/>

Reports on the factory's own delivery, cost, quality and review live in [`packages/meta`](packages/meta/README.md): `node packages/meta/dist/overview.mjs`.

## Install

Requires Node.js 22.18 or newer (`engines.node`): the plugin runs the committed `dist/*.mjs` bundles (built by `packages/sf/build.mjs`), and the repo's scripts and tests run `.ts` sources through Node's built-in type stripping, which is on by default from 22.18. CI runs the tests and the smoke test on 22.18 and on the current release.

From GitHub, on Claude Code 2.1.275 or later:

```sh
/plugin install sf --marketplace assisrafael/agentic-software-factory
```

Or from a clone of the repo:

```sh
claude plugin marketplace add .
claude plugin install sf@software-factory
```

The root marketplace (`.claude-plugin/marketplace.json`) lists `sf` with a `git-subdir` source pinned to the `release` branch (path `packages/sf`), so the plugin is installed from the CI-built `release` branch and only that folder reaches the install cache. See [`docs/release.md`](docs/release.md).

The plugin gives you:

| | |
|---|---|
| `/sf:project:plan <concept or id>` | Expand a concept into a draft project plan, after a short interview. |
| `/sf:task:add <description>` | Add one task to a project or as an ad hoc task; asks whether a human has to do something first and can add that as a human task. |
| `/sf:project:new <name> <ID> [priority] [description]` | Create an empty, active project without a plan; the description becomes its Goal. |
| `/sf:project:approve <id>` | Approve a draft project: the planner writes its tasks, then the project waits paused for your review. |
| `/sf:project:resume <id>`, `/sf:project:pause <id>` | Let a project's tasks start, or hold them. |
| `/sf:project:done <id>`, `/sf:project:cancel <id>` | Close a finished project, or cancel one (its tasks must be finished or cancelled first). |
| `/sf:task:cancel <task>` | Cancel one task. |
| `/sf:task:done <task>` | Close a human task (`assignee: human`) once you have done the step. |
| `/sf:idea:add <words>`, `/sf:idea:note <id>`, `/sf:idea:park <id> <reason>`, `/sf:idea:drop <id> <reason>`, `/sf:idea:reopen <id>`, `/sf:idea:promote <id>` | Manage ideas: create one, keep its notes current, set it aside or drop it with a reason, bring it back, or promote it to a project. |
| `/sf:task:retry <task> [--reset-rounds]` | Put a blocked task back to `todo` (`--all --reason <blocked_reason>` for every task blocked for that reason). |
| `/sf:task:resolve <task>` | Bring the base branch into a task's branch and PR now; a resolver handles conflicts. Works with any merge mode. |
| `/sf:dispatcher:start` | Start the dispatcher in the background. |
| `/sf:dispatcher:pause`, `/sf:dispatcher:resume` | Hold or release new agents; running ones finish. |
| `/sf:dispatcher:restart` | Stop and start the dispatcher so it loads new engine code; running agents keep going. |
| `/sf:plugin:update` | Replace the installed plugin with the marketplace's current commit: pauses the dispatcher, waits for running agents, reinstalls, restarts. `claude plugin update` alone does nothing while the version stays `0.1.0`. |
| `/sf:dispatcher:stop` | Stop the dispatcher; running agents keep going. |
| `/sf:status` | Dispatcher, projects and tasks at a glance. |
| sidebar (`sf-dispatcher-sidebar` toggles it) | Dispatcher, projects, tasks and plan usage. Needs a setup where plugin hooks are allowed. |

Run the commands from inside a *factory folder* (a folder with `config.yml` and `projects/`), or set `$FACTORY_CONTROL`.

## Quick start

1. Install the plugin (above).
2. Scaffold a factory folder: `/sf:factory:init <folder>`.
3. Clone the repo to build into `.repos/` (`git clone <url> .repos/<name>`); `/sf:project:plan` and init can also clone it for you.
4. Plan a project: `/sf:project:plan <concept>`, then answer the short interview.
5. Review the draft and approve it: `/sf:project:approve <id>`. The planner writes the tasks.
6. Start the dispatcher: `/sf:dispatcher:start`. Follow progress with `/sf:status`.

## Layout

| Path | What it is |
|---|---|
| `packages/sf/` | The plugin: rules (`README.md`, `CLAUDE.md`), `config.example.yml`, the engine (TypeScript in `src/`, built and committed in `dist/`; dispatcher and its scout, builder, reviewer, resolver and planner agents), `commands/`, and the sidebar mod in `hooks/` and `types/`. |
| `examples/factory/` | The sample factory: `config.yml`, `projects/`, `tasks/`, and `.dispatcher/` (runtime state, gitignored). Holds the sample-app projects and a few ad hoc tasks. |
| `packages/core/` | `@software-factory/core`: the internal library (config, task files, repos, locations) bundled into the plugin's `dist/`; see its `README.md`. |
| `packages/docs/` | The documentation site (VitePress), generated from these READMEs, the commands and the config template; see its `README.md`. |
| `.repos/` | Repos the factory builds, gitignored. |
| `.worktrees/` | One git worktree per task in progress, gitignored. |

## Run it without the plugin

From a factory folder such as `examples/factory/`:

```sh
node ../../packages/sf/dist/dispatch.mjs dry-run   # what would start
node ../../packages/sf/dist/dispatch.mjs run       # poll and start agents until `stop` (stays up when idle)
node ../../packages/sf/dist/dispatch.mjs status
node ../../packages/sf/dist/watch.mjs              # live dashboard (p pause, s start, x stop, c closed projects)
```

The dispatcher finds the factory folder as `$FACTORY_CONTROL`, else the current folder if it has `config.yml` and `projects/`, else a sibling `factory-control/`, else `examples/factory/`.

## Merge mode

`merge.mode` in `config.yml` (`auto` or `manual`) can be overridden per project (`merge:` in `project.md`) and per task (`merge:` in the task file).

Read `packages/sf/README.md` for the rules, file formats and commands.

## Git hooks

`pnpm install` points `core.hooksPath` at the tracked `.githooks/` (worktrees share it). A commit or a merge that touches a build input (`packages/*/src/**`, `packages/sf/build.mjs`, `package.json`, `pnpm-lock.yaml`, `packages/sf/dist/**`) runs `pnpm build` and adds `packages/sf/dist` to it, so `dist/` is never stale; other commits exit at once. A failing build aborts the commit or merge, and a missing `node_modules` triggers `pnpm install --frozen-lockfile` first. For a clean merge, `pre-merge-commit` rebuilds and `post-merge` folds the result into the merge commit. `git commit --no-verify` skips them; CI `build:check` and the required `checks` status remain the backstop.

## License

MIT, see `LICENSE`.
