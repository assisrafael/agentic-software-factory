---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/feedback.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# Only trusted people's PR comments become instructions to a builder

## Goal
Gap 5 of docs/GUARDRAILS.md: comments from outside collaborators cannot steer a builder.

## Details
Today any non-bot author's review or comment (including the factory's own account) on a PR is turned into must-fix work for a builder (`src/feedback.ts`). The text is framed as data, but it is still the input of an agent with write access.

- New `feedback.authors`: `collaborators` (default: users whose permission on the repo is `write` or higher, from `gh api repos/{owner}/{repo}/collaborators/{login}/permission`, cached for the pass), `any` (today), or an explicit list of logins.
- A comment from anyone else is ignored and logged once (author and PR), never fed to an agent.
- Document it in README "Human feedback on a pull request".

## Acceptance criteria
- Tests with a fake `gh`: a collaborator's review is taken in, a stranger's is ignored and logged once, `any` and an explicit list behave as described.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
