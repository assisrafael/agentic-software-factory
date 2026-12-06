# Control cost, safety and merging

Set limits on spend, keep sensitive files out of automatic merges, and choose who merges pull requests. Every setting below is named as it appears in the [Config reference](/config), where its default is shown; the rules behind them are on the [Rules reference](/concepts/rules).

## Limit spend

The `budget` section of `config.yml` sets a limit for every project:

- `budget.default_max_tokens` caps the input and output tokens of a project's agent runs.
- `budget.default_max_usd` caps the dollars they cost.

Both are `null` (unlimited) in the template. A project can set its own limit with `max_tokens:` or `max_usd:` in its `project.md`; the project's value wins over the default.

When a project reaches a limit, the dispatcher pauses it. Agents already running finish and still count. Raise the limit, then resume the project with [`/sf:project:resume`](/commands). Resuming without raising the limit pauses the project again.

To see what has been spent, run `node dist/dispatch.mjs cost` (see [Commands](/commands)). How the counts are made, including what is left out of the token total, is under Projects in the [Rules reference](/concepts/rules).

## Keep sensitive files out of automatic merges

`merge.protected_paths` lists globs of files that only a person may merge changes to. A pull request that touches one is never merged by the dispatcher, even with `merge.mode: auto`: it is labelled with `merge.pr_label_human` and waits for you.

To protect more files for one project or one task, add a `protected_paths:` list to its frontmatter; it extends the config list. To change the list for everything, edit `merge.protected_paths`, keeping the entries you still want, since your list replaces the default.

The full rule, including which files are checked, is in [Protected paths](https://github.com/assisrafael/agentic-software-factory/blob/main/packages/sf/README.md#protected-paths) in the plugin README.

## Choose how pull requests are merged

`merge.mode` decides who merges an approved pull request:

- `auto`: the dispatcher lands approved branches itself.
- `manual`: you merge.

Override it with `merge: auto` or `merge: manual` in a project's `project.md`, or in a single task file. The task wins over the project, and the project over `merge.mode`. Use `manual` on tasks you want to look at yourself, and leave the rest on `auto`.

`merge.pr_method` chooses how the pull request lands: `merge`, `squash` or `rebase`.

While a pull request is waiting, `merge.pr_label_hold` marks it so it is not merged by accident, and `merge.pr_label` marks one the reviewer approved. The steps the dispatcher takes before an automatic merge, and what to do for a manual one, are under Merging in the [Rules reference](/concepts/rules#merging).

## Require review before merge

With `reviewer.enabled` on, an agent reviews every task before it can merge, and only an approved branch is merged. If you turn it off, tasks stay in review until you look at them. `reviewer.max_rework_rounds` limits how many times a review may send a task back before it is blocked.

When the base branch moves under a reviewed branch, `merge.rereview` decides whether it is reviewed again, and `merge.rereview_paths` forces a new review for changes to the globs it lists. For a human to approve every change, set `merge: manual` as above.

What the reviewer checks is described under [The reviewer](/concepts/rules#the-reviewer) in the Rules reference.
