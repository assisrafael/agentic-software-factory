---
status: todo
repo: /root/workspace
depends_on: [SF-0028, SF-0013]
touches: [.github/workflows/, package.json]
---

# GitHub Actions CI

## Goal
Every push and pull request runs the full quality gate.

## Details
A workflow (`.github/workflows/ci.yml`) on pnpm and Node 26 running: install with frozen lockfile, `pnpm typecheck`, `pnpm test`, lint (add a minimal linter with a config, such as eslint or biome, root script `pnpm lint`, passing on the current code), `pnpm build:check` (dist freshness), `claude plugin validate` on the marketplace and plugin when the CLI is installable in CI (document if not), and `pnpm smoke`. Cache the pnpm store. Run the same commands locally to confirm.

## Acceptance criteria
- Every step passes locally; the workflow file parses (`actionlint` if available).
- The workflow lists each of the six checks as a separate step.
