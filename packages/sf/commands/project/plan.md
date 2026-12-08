---
description: ‹concept or project id› — Turn a concept into a draft project plan for the software factory by expanding it and interviewing the user, or refine an existing project.
argument-hint: <concept or project id>
---

# Plan a project

Input (`$ARGUMENTS`): a concept (free text) or the id/name of an existing project. Output: a **draft** `project.md` in the factory folder (`examples/factory/projects/<name>/`, relative to `/root/workspace`). You write no task files and never approve: the human reviews and runs `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project approve <id>`, after which the dispatcher's planner writes the tasks. Do not use the `asf` plugin and do not write memories.

## 1. Gather context (read-only, before asking anything)

- `${CLAUDE_PLUGIN_ROOT}/README.md` (task format, "Projects", "Planning a project") and the factory folder's `config.yml`.
- `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project list`, and the `project.md` of related projects, so ids, names and scope do not collide.
- The target repo(s) the concept implies (a GitHub URL not yet in `.repos/` is cloned by `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs repo clone <url>`: offer it to the user, and `project approve` clones any `repos:` URL still missing): structure, stack, conventions, tests, README. If the repo is unclear, ask in round 1.
- For an existing project id: its `project.md`, its tasks (status, goals) and the repo state.

**Seeded from an idea.** When the input is an idea id (e.g. `I00001`; used by `/sf:idea:promote`), read it with `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea show <id>` and treat its summary, decisions, leaning and rejected items as the concept and as settled context. In the interview skip every question the idea already answers (carry its decisions into Decisions and its rejected items into Non-goals or Decisions), and ask the idea's open questions. This skill does not change the idea's status: linking is done by the caller with `idea link` once the draft exists. A plain concept or project id works exactly as before.

## 2. Expand the concept

Write, in chat, a short expansion: what you understand the goal to be, the main parts, assumptions you are making, risks, and what you cannot tell from the repo. Keep it under about 15 lines. Label guesses as guesses.

## 3. Interview

Use AskUserQuestion in **rounds of 3 to 4 questions**, multiple choice, grouped by theme: scope and non-goals, technical choices, constraints (repos, deadlines, dependencies, quality bar), definition of done. Each round builds on the earlier answers; put your recommended option first. Do not ask what the repo or the README already answers. Stop when the plan can be written without guessing; usually 2 to 4 rounds. Anything the user leaves unresolved goes under Open questions, not into a guess.

For an existing project, interview only about the change.

## 4. Write the draft

New project: pick a kebab-case name and a 2 to 6 capital-letter id that is unused, then run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project draft <name> <ID> [priority]` and fill the `project.md` it creates (keep the frontmatter, add `repos: [/absolute/path, ...]`). Sections, in this order:

```text
## Goal            what is true when the project is done (observable)
## Non-goals       explicitly out of scope
## Milestones      ordered phases; each: outcome and what it depends on (no task-level steps)
## Repos and stack which repo gets what; languages, frameworks, tools decided
## Decisions       each interview answer and each choice you took yourself that shaped the plan, with its reason (one `- <decision>: <reason>` line each)
## Open questions  `- [ ]` per unresolved item (approve is refused while any is unchecked)
```

Existing project: do not touch its other sections; append `## Change YYYY-MM-DD: <title>` with the same kind of content (goal, non-goals, milestones, decisions, open questions of the change) and set `change: draft` in the frontmatter.

Keep it high level: milestones, not tasks. The planner derives the tasks.

## 5. Hand over

Reply in a few lines: the path of `project.md`, the milestones in one line each, any open questions, and the next step: edit the file or tell you what to change; then `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs project approve <id>` (the dispatcher must be running; after planning the project is paused for a last look, then `project resume <id>`). If the user asks for changes, edit the draft and show what changed. Never run `approve` yourself unless the user explicitly asks.
