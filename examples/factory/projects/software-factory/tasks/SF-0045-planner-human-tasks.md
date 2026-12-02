---
status: todo
repo: /root/workspace
depends_on: [SF-0009, SF-0042]
touches: [packages/sf/src/agents/planner.mjs, packages/sf/src/agents/planner.ts]
---

# Planner writes human tasks for what agents cannot do

## Goal
The planner turns every step an agent cannot perform into a human task placed before the work that needs it.

## Details
Add to the planner prompt: steps that need a person (repository or organization settings, enabling a service such as GitHub Pages, secrets and tokens or their permissions, DNS, accounts, approvals) become tasks with `assignee: human`, a clear numbered instruction list in Details, and, when it can be tested from a shell, a `check:` command that exits 0 once the step is done (for example `gh api repos/<owner>/<repo>/pages`). Tasks that depend on the step list it in `depends_on`. The planner must not invent human steps that the plan does not require, and must not give a human task a `repo`. This is a deliberate change of planner behavior (milestone 10 of the plan).

## Acceptance criteria
- A test of the prompt builder shows the human-task rule, the `assignee: human` format and the `check:` example in the prompt.
- No other part of the prompt changes.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.
