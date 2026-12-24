# Tutorial: from install to a merged change

This walk-through takes you from nothing installed to a small change built, reviewed and merged in your own repository. It uses only what the plugin ships today. Each command is listed on the [Commands](/commands) page, every setting named here is in the [Config](/config) reference, and the rules agents follow are in the [Rules reference](/concepts/rules); this page does not repeat them.

The output blocks below were captured from the sample factory (`examples/factory/`) by `pnpm --filter docs capture`, so your own output will differ in names and counts.

## What you need

- Node.js 22.18 or newer, `git`, `pnpm` and the `gh` command, signed in to GitHub.
- Claude Code 2.1.275 or later.
- A GitHub repository you own and can push branches and open pull requests in. A scratch repo is fine.
- A small, generic change in mind, for example "add a short Contributing section to the README" or "add a `.editorconfig`".

## The path

![The workflow from idea to merged pull request: you describe a concept, the plan command drafts a project plan, you approve it, the planner writes the tasks, builders and reviewers work each task, and approved pull requests are merged.](/diagrams/workflow.svg)

## Steps

1. **Install the plugin.**
   In Claude Code run `/plugin install sf --marketplace assisrafael/agentic-software-factory`. The [Getting started](/getting-started) page has the install from a clone as well.

2. **Scaffold a factory folder: `/sf:factory:init <folder>`.**
   It writes `config.yml`, `projects/`, `tasks/` and a rules file. Change into that folder; run every later command from there, or set `$FACTORY_CONTROL`. If the repo you want to change is not cloned yet, pass `--repo <github url>` to init and it clones the repo into `.repos/`.

3. **Check the setup: `/sf:doctor`.**
   It reports each tool, credential and config check as `ok`, `warn` or `fail`. Fix every `fail` before going on; a `warn` is often fine.

   <<< @/snippets/doctor.txt

4. **Plan the change: `/sf:project:plan <concept>`.**
   For example `/sf:project:plan add a Contributing section to the README`. Claude reads your repo, expands the concept and interviews you with a few multiple-choice questions. It then writes a draft `project.md`. No tasks exist yet.

5. **Review the draft.**
   Open `projects/<name>/project.md`, edit it and settle every open question: approval is refused while one is unchecked.

6. **Start the dispatcher: `/sf:dispatcher:start`.**
   The planner and every agent run inside the dispatcher. With nothing to do yet, a dry run shows an empty plan:

   <<< @/snippets/dry-run.txt

7. **Approve the plan: `/sf:project:approve <id>`.**
   On its next cycle the planner writes the project's tasks, then the project waits paused so you can look at them.

8. **Check the tasks: `/sf:lint` and `/sf:status`.**
   Lint checks the projects and tasks against the field registry and graph rules:

   <<< @/snippets/lint.txt

   `/sf:status` lists the dispatcher state, the projects and the tasks. Add or cancel a task now with `/sf:task:add` or `/sf:task:cancel` if something is off.

9. **Resume the project: `/sf:project:resume <id>`.**
   Its tasks start, as many at once as `max_parallel_workers` in `config.yml` allows.

10. **Watch the tasks reach done.**
    Run `/sf:status` as often as you like. A task moves through the stages below: a builder works it in its own git worktree and opens a pull request, a reviewer checks it, and the dispatcher merges it according to your `merge` setting.

    ![Task lifecycle: a task moves from todo to doing when a builder starts, to review when the builder reports, and to done once the reviewer approves and the pull request is merged. Requested changes send it back to todo. A task that cannot proceed becomes blocked until a person retries it, and a person can cancel any unfinished task.](/diagrams/lifecycle.svg)

    `/sf:status` summarizes open work and does not list finished tasks. To see every task, including the done ones, run `node dist/dispatch.mjs status` from the plugin. This is its output in the sample factory, whose projects have finished:

    ::: details Full `status` output
    <<< @/snippets/status.txt
    :::

    When every task of your project is `done`, your change is merged in your repository. If a task shows `blocked`, see [Unblock and recover](/guides/unblock-and-recover).

11. **Close the project: `/sf:project:done <id>`.**
    This is allowed once every task is done or cancelled.

## Where next

- [Plan, approve and run a project](/guides/plan-approve-run) covers the same flow in more detail, with pausing and resuming.
- [Add a task](/guides/add-a-task), [Cost, safety and merging](/guides/cost-safety-merging) and [Unblock and recover](/guides/unblock-and-recover) are the other how-to guides.
- [Concepts](/concepts/) explains how the pieces fit together.
