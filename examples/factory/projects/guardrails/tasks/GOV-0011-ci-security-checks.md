---
status: todo
repo: .
depends_on: [RVW-0011]
touches: [.github/workflows/, CLAUDE.md, docs/GUARDRAILS.md]
---

# CI scans for secrets and vulnerable dependencies

## Goal
Gaps 7 and 8 of docs/GUARDRAILS.md: supply-chain and secret problems fail the PR.

## Details
- A `security` job in `.github/workflows/ci.yml` (or `security.yml`): secret scanning with gitleaks over the PR's commits (action pinned by commit SHA), `pnpm audit --prod --audit-level high`, and GitHub's dependency-review action on pull requests.
- It is not a required check yet; the task says in the PR body how to add it to the ruleset.
- Document the jobs in `CLAUDE.md` and docs/GUARDRAILS.md.

## Acceptance criteria
- The workflow parses; the three steps are separate, named and pinned; the PR body lists how to make it required.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check` pass.
