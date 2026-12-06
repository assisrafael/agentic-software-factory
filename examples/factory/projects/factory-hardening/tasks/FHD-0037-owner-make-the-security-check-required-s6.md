---
status: cancelled
assignee: human
depends_on: []
updated: 2026-12-04 20:03
---

# Owner: make the security check required (S6)

## Goal
The `security` job (gitleaks, `pnpm audit`, dependency review) is a required status check. Finding S6; `docs/GUARDRAILS.md` gaps 7 and 8.

## Details
A ruleset change only the repository owner can make:
1. On GitHub open Settings, Rules, Rulesets, the ruleset of the default branch.
2. Under "Require status checks to pass", add `security` next to `checks`.
3. If you want the dependency review step to run, enable the dependency graph (Settings, Advanced Security) and set the repository variable `DEPENDENCY_GRAPH_ENABLED` to `true`.
4. Close this task with `/sf:task:done <this task>`.

## Acceptance criteria
- `security` appears in the ruleset's required status checks and this task is closed with `/sf:task:done`.

## Log

- 2026-12-04 20:03 cancelled by a human
