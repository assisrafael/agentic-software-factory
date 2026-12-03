---
status: todo
repo: .
depends_on: []
touches: [.github/, SECURITY.md, CLAUDE.md]
---

# The repository has owners, dependency updates and a security policy

## Goal
The basics of a maintained repository exist and are enforced where GitHub can enforce them.

## Details
Review finding: no `CODEOWNERS`, no Dependabot configuration, no `SECURITY.md`, and every GitHub Action is pinned by tag (`@v4`) rather than commit.

- `.github/CODEOWNERS`: the repository owner (read it from `git remote`) owns `.github/`, `.githooks/`, `package.json`, `pnpm-lock.yaml`, `packages/sf/src/`, `packages/core/src/`, `docs/`.
- `.github/dependabot.yml`: weekly updates for `github-actions` and `npm`, grouped, limited to 5 open PRs.
- Pin every `uses:` in `.github/workflows/*.yml` to a full commit SHA with the version in a comment (look the SHAs up with `gh api`).
- `SECURITY.md`: how to report a vulnerability (GitHub private reporting) and what the supported version is.
- Say in `CLAUDE.md` that the human-only paths are the ones in CODEOWNERS.

## Acceptance criteria
- The four files exist, `actionlint` or a YAML parse accepts the workflows, and no `uses:` without a SHA remains (a test or a CI step greps for it).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check` pass.
