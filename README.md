# agentic-software-factory

A pool of tasks and projects written in markdown and built by background Claude agents, scheduled by a plain, dependency-free Node dispatcher. It ships as one Claude Code plugin, `sf`. The factory improves itself: the `software-factory` project in the sample factory builds this repo.

## Install

Clone the repo, then:

```sh
claude plugin marketplace add ./packages/sf
claude plugin install sf@software-factory
```

The marketplace lives in `packages/sf/`, so installing straight from the GitHub repo does not work yet (planned in the `software-factory` project).

The plugin gives you:

| | |
|---|---|
| `/sf:plan-project <concept or id>` | Expand a concept into a draft project plan, after a short interview. |
| `/sf:add-task <description>` | Add one task to a project or as an ad hoc task. |
| `/sf:start-dispatcher` | Start the dispatcher in the background. |
| `dispatcher-status` sidebar | Dispatcher, projects, tasks and plan usage. Needs a setup where plugin hooks are allowed. |

Run the skills from inside a *factory folder* (a folder with `config.yml` and `projects/`), or set `$FACTORY_CONTROL`.

## Layout

| Path | What it is |
|---|---|
| `packages/sf/` | The plugin: rules (`README.md`, `CLAUDE.md`), `config.example.yml`, the engine in `src/` (dispatcher and its scout, builder, reviewer, resolver and planner agents), `skills/`, and the sidebar mod in `hooks/` and `types/`. |
| `examples/factory/` | The sample factory: `config.yml`, `projects/`, `tasks/`, and `.dispatcher/` (runtime state, gitignored). Includes the `software-factory` project that builds this repo. |
| `.repos/` | Repos the factory builds, gitignored. |
| `.worktrees/` | One git worktree per task in progress, gitignored. |

## Run it without the plugin

From a factory folder such as `examples/factory/`:

```sh
node ../../packages/sf/src/dispatch.mjs dry-run   # what would start
node ../../packages/sf/src/dispatch.mjs run       # loop until nothing is todo/doing/review
node ../../packages/sf/src/dispatch.mjs status
node ../../packages/sf/src/watch.mjs              # live dashboard (p pause, s start, x stop)
```

The dispatcher finds the factory folder as `$FACTORY_CONTROL`, else the current folder if it has `config.yml` and `projects/`, else a sibling `factory-control/`, else `examples/factory/`.

## Merge mode

`merge.mode` in `config.yml` (`auto` or `manual`) can be overridden per project (`merge:` in `project.md`) and per task (`merge:` in the task file).

Read `packages/sf/README.md` for the rules, file formats and commands.
