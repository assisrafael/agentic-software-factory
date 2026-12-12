# Auditor design note

How audit tasks, lenses, findings and the auditor settings fit together. This is what shipped in the `auditor-agent` project; the user guide is the README's "Audit tasks and the auditor". If the behaviour changes, change this note with it.

## Audit tasks

A task is declared as an audit task with a new frontmatter field `audit: <lens>` (for example `audit: security`) on a task that has a `repo:`. The field is refused on human tasks and on tasks without a `repo:`, and it is validated against the lenses that exist (an unknown lens is an error in `/sf:lint`).

An audit task is run by an **auditor**, a new role next to scout, builder, reviewer, resolver and planner, instead of a builder. The auditor works read-only in a worktree of the task's repo. It never changes code, never commits and never opens a pull request. It records what it finds with `sf-auditor` (`finding`, `log`, `assumption`, `decision`, `result`, `blocked`), the way a builder reports with `sf-builder`.

## Lenses

A lens is a rules file: it tells the auditor what to look for and what counts as evidence. The shared auditor rules (`rules/auditor.md`) apply to every audit; the lens file (`rules/lenses/<lens>.md`) adds the subject. A lens is available when its file exists, so adding a lens means adding one rules file (and listing it in the lens documentation), with no engine change. Three lenses ship: `security`, `architecture` (system structure, communication, data and state, scalability and resilience) and `devops` (CI/CD, infrastructure as code, code quality tooling, test setup). Declare one with `audit: security`, `audit: architecture` or `audit: devops`; the mechanism is generic.

## Findings

Findings live on the task file, in a `## Findings` section placed like `## Review`, parsed by a module that follows `packages/core/src/tasks/review.ts`. They travel with the task and need no other store. The auditor writes them through `sf-auditor finding`; it never edits the task file.

Each finding has:

| Field | Meaning |
|---|---|
| severity | how serious the problem is (`critical`, `high`, `medium`, `low`, `info`) |
| location | where in the audited repo: a file (with a line), a folder (trailing slash, no line) or the whole repo (`.`, no line) |
| evidence | what in the code shows the problem (a quote or a short trace) |
| recommended fix | what to change, in words |
| validation | the reviewer's state, `confirmed` or `unverified`, with a reason |

A new finding starts as `pending`. The reviewer then checks each finding against the code and sets its state and reason, reusing its existing flow and limits; a finding counts only once confirmed. The audit task's result is the findings summary, and the task is `done` once every finding is judged; a review that leaves one pending is `failed` and waits for a person.

### Location

A line makes sense only for a file. A finding about an absence or a design trait that no single file shows (no rollback step, a tangled module layout) is located at a folder (`src/`) or at the whole repo (`.`) and carries no line. Evidence is required in every case: what was checked and what was seen or found missing, so a finding without it is not recorded.

## Report only

Findings are only recorded. **Fix tasks are never created automatically, and none is proposed automatically.** Turning a finding into a fix task stays a manual step (`/sf:task:add`).

## Settings

An `auditor:` section in `config.yml`, next to `reviewer:` and `scheduler:`, with defaults in `packages/sf/config.example.yml`. There is no per-task model or effort field.

| Key | Default | Meaning |
|---|---|---|
| `model` | `opus` | auditor model (same forms as `workers.model`) |
| `effort` | `high` | auditor effort |
| `max_minutes` | 30 | an auditor that runs longer is stopped |
| `max_parallel_auditors` | 1 | auditors running at once (also limited by `dispatcher.max_parallel_workers`) |

Builders keep the factory defaults (`sonnet`, `medium`): building the feature does not need opus, auditing does. A transient auditor failure puts the task back to `todo` for another run, up to `recovery.max_retries`. Runs show up in the metrics and the trace as `auditor_started`, `auditor_finished`, `auditor_timeout` and `auditor_retry`.

## Migration

The new keys are optional: when the `auditor:` section is missing, the defaults above apply, so an existing factory keeps working untouched. `/sf:factory:migrate` adds the section with its defaults (`--dry-run` shows the change) and writes the new format version; `/sf:doctor` and `/sf:lint` know the field and the section. Tasks without `audit:` behave as before.
