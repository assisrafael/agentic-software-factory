---
status: todo
repo: /root/workspace
depends_on: [SF-0049, SF-0028, SF-0013]
touches: [.github/workflows/, package.json]
---

# CI: extend with plugin validation and the smoke test

## Goal
The CI workflow from SF-0049 also runs the plugin validation and the sample-factory smoke test.

## Details
Extend `.github/workflows/ci.yml` (created by SF-0049, which already runs lint, format check, typecheck, tests and the dist check) with two more steps: `claude plugin validate` on the marketplace and the plugin when the CLI is installable in CI (document it if not), and `pnpm smoke`. Run the same commands locally to confirm.

## Acceptance criteria
- Every step passes locally; the workflow file parses (`actionlint` if available).
- The workflow lists the validation and the smoke test as separate steps, after SF-0049's five.
