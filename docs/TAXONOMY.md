# Taxonomy: the factory's controlled vocabulary

Values the engine reads or writes. Anything outside these lists is free text.

## Statuses

| Task `status` | Meaning |
|---|---|
| `todo` | Ready once dependencies are `done` |
| `doing` | A builder owns it |
| `review` | Branch or PR ready; reviewer, then merge (or a human) |
| `done` | Merged into the base branch, or non-repo task delivered |
| `blocked` | Cannot proceed; `blocked_reason` holds the code (below), the Log the detail |
| `cancelled` | Stopped by a human; never restarts |

| Project `status` | Meaning |
|---|---|
| `draft` | Plan being written or refined; ignored by the dispatcher |
| `planning` | Approved; a planner is writing the tasks |
| `active` | Gets new agents |
| `paused` | Running agents stopped, none start (also where the planner leaves a project) |
| `done`, `cancelled` | Closed; every task finished or cancelled first |

## Enumerated fields

| Field | Values |
|---|---|
| `priority` | `low`, `medium`, `high`, `critical` |
| `review_verdict` | `pending`, `approved`, `changes_requested`, `sent_back`, `failed` |
| `rework_reason` | `review`, `human`, `ci` |
| `merge` (task, project, `merge.mode`) | `auto`, `manual` |
| `overlap` (task, project, `scheduler.overlap`) | `serialize`, `off` |
| `merge.rereview` | `overlap`, `always`, `never` |
| `merge.pr_method` | `merge`, `squash`, `rebase` |
| `workers.on_ambiguity` | `assume`, `block` |
| `effort` | `low`, `medium`, `high`, `xhigh`, `max` |
| `model` | alias (`sonnet`, `opus`, `fable`), a full name, or `null` |

## Kinds

- **Agent kinds:** scout, builder, reviewer, resolver, planner. Each is a headless `claude -p`; all count against `dispatcher.max_parallel_workers`.
- **Task kinds** (derived, not a field): *code* (has `repo`), *research or writing* (no `repo`, finishes as `done` with a Result), *human* (`assignee: human`, optional `check:` command; in progress, see the human-tasks PRs).
- **Failure classes** (`classifyRun`): usage limit, transient API error or crash, could not start, real error. Only the first three are retried.
- **Event types** (`.dispatcher/events.jsonl`): the typed `EVENT_TYPES` list in core (`packages/core/src/tasks/fields.ts`), which `event()` requires; listed in [FIELDS.md](FIELDS.md).

## Identifiers and names

| Thing | Form |
|---|---|
| Project folder | lowercase kebab-case |
| Project id | 2 to 6 capital letters, unique, fixed |
| Task name | `<ID>-NNNN-<slug>`, numbered within the project, unique everywhere |
| Branch | `<git.branch_prefix><task name>` (default `task/`) |
| Log line | `- YYYY-MM-DD HH:MM <text>`; conventional prefixes such as `assumption:` |
| Review entry | `### Round N (date) - <verdict>`; `source: human` for PR feedback |

## Glossary: the three places

| Concept | What it is | Name |
|---|---|---|
| The tool | `packages/sf`: engine, commands, agents | "the plugin" (the code), "the dispatcher" (the running process) |
| The factory folder | Where `config.yml`, `projects/`, `tasks/`, `rules` and `.dispatcher/` live (`examples/factory/` holds a sample); can be kept in git by `control_sync` | **factory folder** (formerly also "control folder") |
| The product repos | What the tasks change (`.repos/<name>`, or `.` for this monorepo) | "repo" |

- **Monorepo:** in this repo one checkout is both the plugin (`packages/sf/`) and the factory folder (`examples/factory/`). That double role is the usual source of confusion.
- **`FACTORY_CONTROL`:** the environment variable that points at the factory folder. Kept as a compatibility name; the code identifier `CONTROL` keeps it too.
- **Control copy:** the dispatcher-owned copy of a task or project file in the factory folder, as opposed to the copy a builder's worktree holds (see `CLAUDE.md`). Only the control copy is read by the dispatcher.

## Blocked reasons

`blocked_reason` is set with `status: blocked` and cleared when the task leaves `blocked`. `status`, the sidebar and the watch view show it next to blocked tasks.

| Code | Set when |
|---|---|
| `dep_cancelled` | A dependency was cancelled (`blocked_dep` names it) |
| `dep_ci_fix` | Red CI shared with the base or other PRs; waits on a filed fix task (`blocked_dep` names it), retried once when it is done |
| `builder_failed` | The builder exited without a final status |
| `builder_timeout` | The builder ran past `workers.max_task_hours` |
| `auditor_timeout` | The auditor ran past `auditor.max_minutes` |
| `auditor_failed` | The auditor kept failing for a transient reason until `recovery.max_retries` was used up |
| `no_commits` | The branch has no commits, or a rework added none |
| `branch_gone` | The branch no longer exists and was not merged, or a task in review has no local branch and origin does not have it either. Recovery: a branch only on origin is fetched automatically before review; otherwise recover the commits by hand (or `task retry` after restoring the branch) |
| `pr_closed` | The PR was closed without merging |
| `conflict_limit` | `merge.max_conflict_rounds` reached |
| `merge_attempts` | `merge.max_attempts` reached |
| `rework_limit` | `reviewer.max_rework_rounds` reached (review or human feedback) |
| `ci_limit` | `ci.max_rounds` reached |
| `repo_unusable` | The task's repo is missing or unusable; recovers by itself: the task returns to `todo` once the repo is usable |
| `start_failed` | The builder could not be started |
| `publish_failed` | Pushing the branch or creating or updating its PR failed `recovery.max_retries` passes in a row; the reason names the failing command |
| `needs_human` | The builder reported `blocked` itself, or the provenance check found pushed commits without a valid `Factory-Task` trailer (a person must fix them) |

## Task phases

`taskPhase(task, context)` (core, `packages/core/src/tasks/phase.ts`) answers "what is this task waiting for?" from the task file plus what a pass already reads: agent records, `pr-state.json`, `ci_state` and footprint holds. `dispatch status`, the view (`view.mjs`), the watch pane and the sidebar all show it; none derives its own.

| Phase | Status | Meaning |
|---|---|---|
| `waiting_deps` | `todo` | A dependency is not `done` (`deps`) |
| `held` | `todo` | Ready, but its files overlap an in-flight task (`by`) |
| `eligible` | `todo` | Ready to start |
| `building` | `doing` | A builder owns it |
| `awaiting_ci` | `review` | PR open, `ci_state` pending or red |
| `awaiting_review` | `review` | Waiting for a reviewer to start |
| `reviewing` | `review` | `review_verdict: pending`, a reviewer runs |
| `approved_waiting_merge` | `review` | Approved; the dispatcher merges, or you do (`merge: manual`) |
| `resolving` | `review` | Approved but the PR conflicts with the base; a resolver runs or is due |
| `rework_queued` | `todo` or `review` | Sent back to the builder (`reason`: `review`, `human`, `ci`) |
| `human_step` | `todo` | A human task whose dependencies are done |
| `blocked` | `blocked` | Cannot proceed (`blocked_reason`) |
| `done`, `cancelled` | same | Closed |

## Done via

`done_via` is set together with `status: done`:

| Value | Set when |
| --- | --- |
| `merged_by_dispatcher` | The dispatcher merged the PR (or fast-forwarded the base) itself |
| `merged_by_person` | The PR or branch was merged by someone else (on GitHub, or locally) and the dispatcher noticed |
| `delivered` | A task without a repo: the builder's `result` is its output |
| `check_passed` | A human task's `check:` command passed |
| `done_by_hand` | A person closed a human task (`task done`) |

The `done` event carries the same value as `via`. `dispatch history <task>` prints a task's timeline: events (status changes, agent runs with models and tokens, conflicts, sent-back reasons) merged with its Log lines, oldest first.

## Gaps

1. **`blocked` is overloaded.** Resolved for tooling by the `blocked_reason` code (see "Blocked reasons"); a matching view filter is still open.
2. **`review` is overloaded.** Resolved for tooling by `taskPhase` (see "Task phases"); the `status` field itself is unchanged.
3. **`done` means two things.** Resolved: `done_via` records why (see "Done via"); `status: done` itself is unchanged.
4. **Log prefixes and event types are conventions.** Event types are resolved: `EVENT_TYPES` is a typed list and `event()` takes only those. Log prefixes remain free text.
5. **Two names for the factory folder, and a double role.** The factory folder had a second name (now replaced; `FACTORY_CONTROL` and "control copy" remain as defined in the glossary). In the monorepo one checkout is both the plugin and the factory folder, see the glossary.
6. **Undocumented fields.** Resolved: every frontmatter field is in the `FIELDS` registry (core), [FIELDS.md](FIELDS.md) is generated from it (`node scripts/gen-fields-doc.mjs`), and a test fails when the engine writes an unregistered field.
