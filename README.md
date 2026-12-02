# agentic-software-factory

A monorepo for an agentic software factory: a pool of tasks and projects written in markdown and built by background Claude agents, scheduled by a plain Node dispatcher. It is being turned into a Claude plugin (`sf`) that other workspaces can install; the factory improves itself through the project in `examples/factory/`.

| Path | What it is |
|---|---|
| `packages/sf/` | The factory's definition: rules (`README.md`, `CLAUDE.md`), `config.example.yml`, and the dispatcher with its agents (scout, builder, reviewer, resolver, planner). The future plugin. |
| `packages/sf-mod/` | The sidebar mod (`dispatcher-status`) that shows the dispatcher, projects, tasks and plan usage. |
| `examples/factory/` | The sample factory: `config.yml`, `projects/`, `tasks/`, and `.dispatcher/` (runtime state, gitignored). Includes the `software-factory` project that builds this repo. |
| `.claude/skills/` | Skills for working in this workspace: `/start-task-dispatcher`, `/plan-project`, `/add-task`. |
| `.repos/` | Repos the factory builds (cloned or moved here), gitignored. |
| `.worktrees/` | One git worktree per task in progress, gitignored. |

## Run it

```sh
node packages/sf/dispatcher/dispatch.mjs dry-run   # what would start
node packages/sf/dispatcher/dispatch.mjs run       # loop until nothing is todo/doing/review
node packages/sf/dispatcher/dispatch.mjs status
node packages/sf/dispatcher/watch.mjs              # live dashboard (p pause, s start, x stop)
```

The dispatcher finds the factory folder as `$FACTORY_CONTROL`, else `examples/factory/`. Read `packages/sf/README.md` for the rules, file formats and commands.
