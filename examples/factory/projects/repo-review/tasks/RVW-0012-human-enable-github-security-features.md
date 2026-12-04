---
status: done
assignee: human
check: gh api repos/assisrafael/agentic-software-factory --jq .security_and_analysis.secret_scanning.status | grep -qx enabled
depends_on: [RVW-0011]
updated: 2026-12-03 14:07
---

# Enable GitHub security features on the repository

## Goal
Secret scanning, push protection, Dependabot alerts and private vulnerability reporting are on.

## Details
These are repository settings the factory cannot change.

1. Open the repository on GitHub: Settings > Code security.
2. Enable: Dependency graph, Dependabot alerts, Dependabot security updates, Secret scanning and Push protection.
3. Settings > Code security > Private vulnerability reporting: Enable.
4. Settings > Branches (the `main` ruleset): add "Require code owner review" only if you want a human on the paths in CODEOWNERS (see the guardrails project).

The check passes once secret scanning is enabled; if the token the factory runs with cannot read that setting, close the task with `/sf:task:done`.

## Acceptance criteria
- `gh api repos/assisrafael/agentic-software-factory --jq .security_and_analysis.secret_scanning.status` prints `enabled`.

## Log

- 2026-12-03 14:07 done by the human
