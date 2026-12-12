---
description: ‹description› — Add one new task (code, research or writing) to a software factory project or as an ad hoc task, after a short adaptive interview.
argument-hint: <description>
---

# Add a task

Input (`$ARGUMENTS`): a short description of the task. Output: one task file, status `todo`, in a project's `tasks/` folder or in the ad hoc `tasks/` folder of the factory folder (the folder with `config.yml`; run from there or set `$FACTORY_CONTROL`). For a whole new body of work use `/sf:project:plan` instead. Do not use the `asf` plugin and do not write memories.

## 1. Gather context (read-only)

- `${CLAUDE_PLUGIN_ROOT}/README.md` ("Task file format", "Projects") for the format and naming rules.
- `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project list` and `status` for projects, their statuses, and existing task names.
- The target repo, if the description implies one: structure, conventions, tests, and the files the task would touch. For a project task, also that project's `project.md` and its tasks, so the new task fits its goal and does not duplicate one.

## 2. Interview (adaptive)

Start from the description and from what the repo and the project already tell you. Ask only about what is still unclear, in one AskUserQuestion round of 2 to 4 multiple-choice questions (a second round only if answers open new gaps; recommended option first). Typical gaps:

- **Placement:** which project, or ad hoc (ask when the description or the context does not settle it; list active, paused and draft projects).
- **Scope and acceptance criteria:** what exactly is in and out, how to check it is done.
- **Repo:** which repository (absent for research or writing tasks).
- **Dependencies:** which existing tasks must be `done` first.
- **Human prerequisites:** whether a person has to do something first (repo settings, secrets, token permissions, DNS, accounts, approvals). If so, offer to add a human task for it too: `assignee: human`, a clear instruction list in Details, and an optional `check:` shell command that exits 0 once the step is done (it runs in the factory folder with a minimal environment, so it cannot use tokens). Show it with the main task, and make the main task depend on it.
- **Priority** (ad hoc only): `low | medium | high | critical`; a project task takes its project's.

If the description is already complete, skip the interview and say what you assumed.

## 3. Draft and confirm

Show the finished task in chat: file name, frontmatter and body. Wait for the user's OK or changes before writing anything.

Format (README, "Task file format"):

```markdown
---
status: todo
repo: <name or .>           # a folder under .repos/, or . for the workspace root; never a path; omit for research or writing tasks
depends_on: [TODO-0003]     # task names or ids; [] if none
touches: [src/x.ts, test/]  # optional: only when it shares files with other tasks
assignee: human             # human prerequisite tasks only; omit for agent tasks
check: ./probe.sh           # optional, human tasks only: exit 0 completes the task
priority: medium            # ad hoc tasks only
---

# Short title

## Goal
## Details
## Acceptance criteria
## Implementation notes   # optional, last; builder hints (files, functions); none for a human task
```

Rules:

- One coherent change a builder can finish and a reviewer can check on its own (roughly 15 to 90 minutes). If it is bigger, propose splitting it into several tasks and add them one by one.
- What each section is for and may contain is defined in the plugin's `rules/common.md` ("Task sections"); follow it.
- A human task is written like any other (same naming, numbering and sections); its Details are the steps for the person. The dispatcher never starts an agent for it and its dependents wait until it is `done`.
- Do not write `## Log`, `## Result` or `## Review`, nor any status other than `todo`.
- Numbering, `depends_on` resolution, cycle check and the file name are done by the CLI in step 4 (the planner's rules): do not compute or write them yourself. `depends_on` entries are existing task names or ids.

## 4. Write and report

After the user confirms, put the task in a draft file (frontmatter with `repo`, `depends_on`, `touches`, `assignee`, `check`; `# Title`; the sections, with Implementation notes when it adds something) in a temp folder and run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs task add --project <name|ID> --file <draft>` (ad hoc: `--adhoc [--priority <p>]` instead of `--project`). It numbers (an ad hoc file is `T<5 digits>-<slug>.md`, referred to as `T00001`), validates and writes the `todo` file; if it refuses, fix the draft or ask. Do not write the task file yourself. Reply in two lines: its path, and when it will start (`node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs dry-run` tells you): at once if its project is `active` or it is ad hoc and dependencies are met, otherwise why it waits (project paused or draft, unmet dependencies). Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`: if it says `dispatcher not running`, add that nothing starts until `/sf:dispatcher:start`. Do not start the dispatcher yourself.
