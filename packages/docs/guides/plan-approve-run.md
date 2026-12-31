# Plan, approve and run a project

Take a concept to a running project. Run every `/sf:` command from the factory folder (the one with `config.yml` and `projects/`), or set `$FACTORY_CONTROL`. Each command is listed on the [Commands](/commands) page; the settings named here are in the [Config](/config) reference, and the rules agents follow are in the [Rules reference](/concepts/rules).

## Before you start

You need a factory folder (see [Getting started](/getting-started)) and a concept: free text describing what you want built.

## Steps

1. **Plan the concept: `/sf:project:plan <concept>`.**
   Claude reads the target repo and your config, writes a short expansion of the concept, then interviews you in rounds of multiple-choice questions. You see a draft `project.md` under `projects/<name>/` with a Goal, Non-goals, Milestones, Repos and stack, Decisions and Open questions. No tasks exist yet, and nothing is approved.

2. **Review the draft.**
   Open `project.md` and edit it, or ask Claude for changes in the same session. Resolve every open question: approval is refused while one is unchecked. Passing an existing project id to `/sf:project:plan` refines that project instead of creating one.

3. **Start the dispatcher: `/sf:dispatcher:start`.**
   The planner runs inside the dispatcher, so it must be running before you approve. The command returns at once and tells you which tasks a dry run would start first. Check it any time with `/sf:status`.

4. **Approve the plan: `/sf:project:approve <id>`.**
   If the draft is incomplete, the command says why and stops. Otherwise the planner writes the project's tasks on the dispatcher's next cycle (`poll_interval_minutes` under `dispatcher` in `config.yml` bounds the wait). When it finishes, the project is paused for a last look.

5. **Look at the tasks: `/sf:status`.**
   It summarizes the dispatcher state, the projects and their open tasks. Fix anything off now, for example add a task with `/sf:task:add` or cancel one with `/sf:task:cancel`.

6. **Start the work: `/sf:project:resume <id>`.**
   The project's tasks begin to start, as many at once as `max_parallel_workers` allows. If the dispatcher is not running, the command says so, and nothing starts until `/sf:dispatcher:start`.

## Pause and resume

- **One project:** `/sf:project:pause <id>` stops its tasks from starting; running agents finish. Undo with `/sf:project:resume <id>`.
- **Everything:** `/sf:dispatcher:pause` sets `dispatcher.paused` in `config.yml` to `true`: running agents finish and no new ones start. Undo with `/sf:dispatcher:resume`.

## When it ends

When every task is finished, close the project with `/sf:project:done <id>`. To abandon one, finish or cancel its tasks, then run `/sf:project:cancel <id>`.
