# Ideas

An idea is a thought that is not yet a project. It lives in one markdown file, `ideas/I00001-<slug>.md`, in the factory folder, and collects what you decided, lean towards, rejected and still ask, until you promote it to a project or let it go.

**The dispatcher ignores ideas.** It never reads them and never starts an agent for one. Only people, the idea skills and commands, `lint`, `status` and the sidebar look at them. The exact rules are in the "Ideas" section of [`packages/sf/README.md`](../packages/sf/README.md), which stays the source of truth.

## Format

```markdown
---
status: open
promoted_to: []
---

# Faster CI

## Summary
Cut the CI run from 12 to under 5 minutes.

## Decisions
- Cache the dependencies, because the install is the slowest step.

## Leaning
## Rejected
## Open questions
## Analysis
```

All six sections must exist. `Decisions` holds only what you agreed to, each with its reason; `Leaning` holds tentative suggestions; `Rejected` holds options that explain the idea's current shape; `Open questions` are removed once answered. There is no `History` section.

## Statuses

`open` (new) and `discussing` are the live ideas. `parked` sets it aside for later; `dropped` means it will not be pursued; both carry a one-line `Status reason:` under the Summary and go back to `open` with `reopen`. `promoted` means it became a project (`promoted_to` lists the project ids) and is set only by linking.

## Commands and skills

| Skill | What it does |
|---|---|
| `/sf:idea:add <words>` | Creates an idea and writes its first summary. |
| `/sf:idea:note <id>` | Updates the sections in place from the conversation, without asking. |
| `/sf:idea:park <id> <reason>` | Parks it (a reason is required). |
| `/sf:idea:drop <id> <reason>` | Drops it (a reason is required). |
| `/sf:idea:reopen <id>` | Reopens a parked or dropped idea. |
| `/sf:idea:promote <id>` | Plans a project seeded from the idea, then links the two. |

Underneath, `dispatch.mjs idea add|list|show|set|park|drop|reopen|link` does the deterministic parts.

## Promotion and the link back

`/sf:idea:promote` follows `/sf:project:plan` with the idea as the seed: what the idea already decided is not asked again, its open questions go into the interview. Once the draft `project.md` exists, `idea link <id> <project>` marks the idea `promoted`, records the project in `promoted_to` and writes `Idea: ideas/<file>` under the plan's title. If planning is abandoned the idea is left unchanged.

## Lint and counts

`lint` errors: a bad status, a missing section, a `History` section, a `promoted_to` that names no project. Warnings: an empty Summary, a promoted idea with open questions, no update for more than 60 days. `status` prints `ideas: N open, M parked` and the sidebar's Overview tab shows `N ideas` after the task counters; open counts `open` and `discussing`.
