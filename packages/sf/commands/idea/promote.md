---
description: ‹idea id› — Promote a software factory idea to a project: plan it seeded from the idea, then link the two.
argument-hint: <idea id>
---

# Promote an idea to a project

Run from the factory folder (the one with `config.yml` and `ideas/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input (`$ARGUMENTS`): an idea id (e.g. `I00001`). If none is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea list` and ask which. Refuse an idea that is already `promoted` or `dropped` (offer `idea reopen` for a dropped one).

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea show <id>` and read the whole idea: summary, decisions, leaning, rejected items and open questions.
2. Follow the `/sf:project:plan` skill (`${CLAUDE_PLUGIN_ROOT}/commands/project/plan.md`) with the idea as the seed ("Seeded from an idea"). Do not copy its steps here. Pass the idea's summary, decisions, leaning and rejected items as context.
   - **Questions the idea already answers are skipped:** a settled decision becomes a line under the plan's Decisions (with its reason); a rejected option goes under Non-goals or Decisions. Do not ask them again.
   - **Open questions are asked:** put each open question of the idea into the interview rounds. Anything the user leaves unresolved goes under the plan's Open questions.
3. When the draft `project.md` exists (and not before), run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea link <id> <project id>`. It marks the idea `promoted`, records the project in `promoted_to` and adds a link back to the idea in the plan. **The idea's status changes only after the draft plan exists, and only through this link command**; if planning is abandoned or fails, leave the idea as it was.
4. Reply in a few lines: the project path, its milestones, any open questions, and that the idea is now promoted. The next step is the plan skill's hand-over (review, then `project approve`); never run `approve` yourself.
