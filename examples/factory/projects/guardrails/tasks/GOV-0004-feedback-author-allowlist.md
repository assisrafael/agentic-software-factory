---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/feedback.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:24
updated: 2026-12-03 23:34
branch: task/GOV-0004-feedback-author-allowlist
base_sha: 49eb3697d78012474e6bb105b3c12a9b5a3e1139
pr: https://github.com/assisrafael/agentic-software-factory/pull/96
ci_state: green
review_verdict: approved
reviewed_sha: b1397cad4380ee81e5fbd9fc148c19414a3924eb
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

## Log

- 2026-12-03 23:24 dispatcher started builder in <worktree>
- 2026-12-03 23:31 assumption: A failed permission lookup counts as not trusted; permission answers are cached 60 s; logins compare case-insensitively; one sorted 'ignored feedback' Log line per pass (log dedup only checks the latest line); older feedback tests run with authors: any since their fake gh has no permission endpoint
- 2026-12-03 23:32 dispatcher started reviewer for b1397ca
- 2026-12-03 23:34 Ran pnpm lint, format:check, typecheck, test (398 pass), build:check and smoke: all green. Acceptance criteria met: collaborators, any and explicit list covered by fake-gh tests, stranger ignored and logged once, README, config.example.yml and GUARDRAILS gap 5 updated, dist committed. No out-of-scope changes. git status clean.
- 2026-12-03 23:34 review approved (round 1), waiting for your merge
- 2026-12-03 23:34 PR https://github.com/assisrafael/agentic-software-factory/pull/96 labeled approved
- 2026-12-03 23:34 PR https://github.com/assisrafael/agentic-software-factory/pull/96 (approved) merged into main on GitHub
- 2026-12-03 23:34 done: PR merged by the dispatcher
- 2026-12-03 23:34 removed worktree <worktree>

## Result

Added feedback.authors (collaborators default via gh permission API, any, or login list) in core config and src/feedback.ts; others' reviews/inline comments are ignored and logged once. README, config.example.yml, GUARDRAILS gap 5 updated; fake-gh tests added; dist committed. lint, format:check, typecheck, test (398 pass), smoke, build:check pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/96

## Review

### Round 1 (2026-12-03 23:34) - reviewer run dd913e99

- **nit** `packages/sf/src/feedback.ts:389` The 'logged once' guarantee relies on appendLogOnce, which only compares against the latest Log line. If another line lands between passes (e.g. a CI wait or merge note) while the stranger's review is still on the PR, the 'ignored feedback' line is written again. The builder's assumption already notes this limit. Acceptable for now; a stored set of already-logged authors would make it exact.

- **nit** `packages/sf/src/feedback.ts:160` authorCheck's fallback branch treats any other string, such as a typo like 'collaborator', as a single allowed login. That fails closed, but nothing warns the operator. Consider a config warning for an unknown mode string.

**Verdict: approved** (b1397ca)
