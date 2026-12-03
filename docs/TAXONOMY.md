# Taxonomy: the factory's controlled vocabulary

Values the engine reads or writes. Anything outside these lists is free text.

## Statuses

| Task `status` | Meaning |
|---|---|
| `todo` | Ready once dependencies are `done` |
| `doing` | A builder owns it |
| `review` | Branch or PR ready; reviewer, then merge (or a human) |
| `done` | Merged into the base branch, or non-repo task delivered |
| `blocked` | Cannot proceed; reason only in the Log |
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
- **Event types** (`.dispatcher/events.jsonl`): `eligible`, `status`, `builder_started`, `scout_started`, `review_started`, `resolver_started`, `planner_started`, `conflict`, `synced`, `sent_back`, `done`, plus `*_finished` records that carry usage.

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
| The factory folder | Where `config.yml`, `projects/`, `tasks/`, `rules` and `.dispatcher/` live (`examples/factory/` here) | **factory folder** (formerly also "control folder") |
| The product repos | What the tasks change (`.repos/<name>`, or `.` for this monorepo) | "repo" |

- **Monorepo:** in this repo one checkout is both the plugin (`packages/sf/`) and the factory folder (`examples/factory/`). That double role is the usual source of confusion.
- **`FACTORY_CONTROL`:** the environment variable that points at the factory folder. Kept as a compatibility name; the code identifier `CONTROL` keeps it too.
- **Control copy:** the dispatcher-owned copy of a task or project file in the factory folder, as opposed to the copy a builder's worktree holds (see `CLAUDE.md`). Only the control copy is read by the dispatcher.

## Gaps

1. **`blocked` is overloaded.** Cancelled dependency (`blocked_dep`), dead builder, builder timeout, conflict limit, merge-attempt limit, closed PR, review failure, needs a human. Only free text tells them apart. A `blocked_reason` code (and a matching view filter) would let tooling react.
2. **`review` is overloaded.** Awaiting a reviewer, approved and waiting, resolving, feedback queued. It is derived from `review_verdict`, `reviewed_sha`, agent records and PR state, so no single field answers "what is this task waiting for?".
3. **`done` means two things.** Merged (code) and delivered (non-repo).
4. **Log prefixes and event types are conventions.** No schema; new event types appear in code only.
5. **Two names for the factory folder, and a double role.** The factory folder had a second name (now replaced; `FACTORY_CONTROL` and "control copy" remain as defined in the glossary). In the monorepo one checkout is both the plugin and the factory folder, see the glossary.
6. **Undocumented fields.** Some frontmatter fields (`retries`, `retry_after`, `review_retries`, `scouted`, `feedback_threads`) appear only in code or the Self-healing section, not in the field list.
