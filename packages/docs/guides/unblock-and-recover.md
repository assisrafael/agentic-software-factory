# Unblock and recover

When a task is stuck or something looks wrong, work through this page from the top. Each problem names the command that diagnoses or fixes it. Run the commands from the factory folder (the one with `config.yml` and `projects/`), or set `$FACTORY_CONTROL`. The full list is in the [Commands reference](/commands).

## See what is going on

Run `/sf:status`. It shows whether the dispatcher runs and is paused, each project's status and counts, and the tasks in progress, in review or blocked. Anything that needs you appears there: a blocked task, or a project waiting for `/sf:project:resume`.

The meaning of each task status is in the [Rules reference](/concepts/rules).

## Find out why a task is blocked

A blocked task carries a `blocked_reason` code and a Log line with the detail. Read the task file for both. The dispatcher's `task show <task>` (run as `node dist/dispatch.mjs task show <task>` from the plugin) prints the reason, the Log line that set it, the counters, the pull request and CI state, and the last agent run's result. The same plugin's `task logs <task>` prints what each agent run said last.

Two checks catch problems that are not the task's fault:

- `/sf:doctor` checks tools, credentials, config and dispatcher state, one line per check. Fix the failures first, then the warnings.
- `/sf:lint` checks projects and tasks against the field registry and graph rules. Fix its errors, then the warnings.

## Retry a blocked task

Once the cause is fixed, run `/sf:task:retry <task>`. It puts the task back to `todo` and keeps its branch and worktree. It refuses while an agent of the task is running, and for human or finished tasks.

- Add `--reset-rounds` to zero the rework, CI, conflict, merge and retry counters when the task ran out of rounds.
- Use `/sf:task:retry --all --reason <blocked_reason>` to retry every blocked task with the same reason, for example after fixing the environment.

If a task is no longer wanted, use `/sf:task:cancel <task>` instead. A human task is closed with `/sf:task:done <task>` once the step is done.

## Resolve merge conflicts

When the base branch has moved under a task in `review`, run `/sf:task:resolve <task>`. It merges the base branch into the task's branch. A clean merge goes to the pull request at once. A conflict starts a resolver agent. The new tip is reviewed again, so the approval has to be earned again. The command finishes its work only while the dispatcher runs, so start it first if needed.

## Stop, pause and restart the dispatcher

| You want to | Run |
|---|---|
| Start it | `/sf:dispatcher:start` |
| Hold new work but let running agents finish | `/sf:dispatcher:pause`, undo with `/sf:dispatcher:resume` |
| Stop it (running agents keep going) | `/sf:dispatcher:stop` |
| Load new engine code | `/sf:dispatcher:restart` |
| Install a newer plugin build | `/sf:plugin:update` |

After a restart the dispatcher picks up running builders and reviewers again. If `/sf:dispatcher:restart` fails, do not start a second dispatcher by hand: read its output and fix the cause first.

## What the factory fixes by itself

You do not need to act on these:

- **Usage limit:** new agents wait until the limit resets, and the task is not counted as failed.
- **Temporary API errors and crashes:** the task is retried after a growing wait, up to a limit, and only then blocked for you.
- **An agent that ends without reporting:** it is resumed once with a nudge to report.
- **A rework that starts behind the base branch:** the base branch is merged into the branch first, so CI runs once on the final tree.
- **Repeated failures across tasks:** a circuit breaker pauses new agents for a while and shows it under NEEDS YOU in `/sf:status`.

The exact rules and settings are in the [Rules reference](/concepts/rules) (Self-healing, and Ambiguity and blocking) and the `recovery:` group of the [Config reference](/config).
