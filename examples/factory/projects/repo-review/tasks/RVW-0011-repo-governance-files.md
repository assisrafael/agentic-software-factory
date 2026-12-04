---
status: done
repo: .
depends_on: []
touches: [.github/, SECURITY.md, CLAUDE.md]
started: 2026-12-03 13:27
pr: https://github.com/assisrafael/agentic-software-factory/pull/63
updated: 2026-12-03 14:00
branch: task/RVW-0011-repo-governance-files
base_sha: 5170eafecbb4849cf39c41941b4a61eeb3a6f901
ci_state: green
review_verdict: approved
reviewed_sha: b809dd647662ea07fb7b82bd4633b7a5819719ea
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

## Log

- 2026-12-03 13:27 dispatcher started builder in <worktree>
- 2026-12-03 13:40 builder: PR #63 opened; owner taken from origin remote (@assisrafael); lint, format, typecheck, test, build:check pass; CI step greps for unpinned uses
- 2026-12-03 13:29 dispatcher started reviewer for b809dd6
- 2026-12-03 13:29 review approved (round 1), waiting for your merge
- 2026-12-03 13:30 PR https://github.com/assisrafael/agentic-software-factory/pull/63 labeled approved
- 2026-12-03 14:00 done: PR merged
- 2026-12-03 14:00 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 13:29) - approved

Checks run in the worktree at b809dd6: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (230 pass, 0 fail) and `pnpm build:check` all pass; `git status` clean afterwards. All three `.github/*.y*ml` files parse as YAML. The six pinned SHAs match what `gh api repos/<action>/commits/<tag>` returns today. The new CI grep prints nothing on the current workflows and does flag `actions/checkout@v4` and `foo/bar@v1` in a throwaway negative test.

- nit: `.github/workflows/ci.yml:33-37` - the pin check greps a regex, so a `docker://image@sha256:...` reference would be flagged as unpinned. No such `uses:` exists, so it is harmless today.
- nit: `.github/workflows/ci.yml:33` - the step runs after `Install`; running it first would give faster feedback. Not blocking.
- nit: `CLAUDE.md` (new "Human-only paths" section) repeats the path list from CODEOWNERS instead of only pointing at it, so the two can drift. The task asks only to say the paths are the ones in CODEOWNERS.
