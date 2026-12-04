---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/sf/src/doctor.ts, packages/sf/commands/, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:50
updated: 2026-12-03 23:56
branch: task/GOV-0006-doctor-command
base_sha: bdccc6112c20e4bdb22d298d60954817680b9aef
pr: https://github.com/assisrafael/agentic-software-factory/pull/98
ci_state: green
review_verdict: approved
reviewed_sha: 8ed937cb07976ed2e495e963a01cf119878a3b73
rework_round: 1
rework_reason: review
---

# `dispatch doctor` checks the environment and credentials

## Goal
Gap 1 of docs/GUARDRAILS.md: the person can see what the factory runs with and what is missing.

## Details
Add `dispatch doctor [--json]` (and `/sf:doctor`). It prints one line per check with ok/warn/fail and exits non-zero on a fail:

- Node version against `engines`; `git`, `gh`, `pnpm` and the configured `claude_command` present.
- `gh auth status`: which account, which token type; warn on a classic token or one with `admin:*`/`delete_repo` scopes and recommend a fine-grained token with contents and pull requests only.
- Git identity set; factory format version current (`migrate --dry-run` clean); `config.yml` parses with no warnings.
- The dispatcher state (running, stale lock, error file, restart file).
- Repo `core.hooksPath` for each repo in `.repos/` that has `.githooks`.

## Acceptance criteria
- Tests with fake `gh`/`git`: each warning and failure path is reported, `--json` is valid, the exit code follows failures.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 23:44 dispatcher started builder in <worktree>
- 2026-12-03 23:47 assumption: Token type comes from the gh auth status token prefix (ghp_ classic, github_pat_ fine-grained); a pending migration, stale lock, unset hooksPath are warns; missing tools/identity/login and pass-error or failed restart are fails
- 2026-12-03 23:49 dispatcher started reviewer for 79578f1
- 2026-12-03 23:50 Ran pnpm lint, format:check, typecheck, test (410 pass), smoke, build:check: all pass; git status clean afterwards. Scope is fine (touches list respected, dist committed, CHANGELOG/README/GUARDRAILS updated). The one blocker is test coverage of the warn/fail paths.
- 2026-12-03 23:50 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 23:50 dispatcher started builder in <worktree>
- 2026-12-03 23:54 dispatcher started reviewer for 8ed937c
- 2026-12-03 23:56 Round 2: lint, format:check, typecheck, test (418 pass), smoke, build:check all pass; git status clean. Round 1 must-fix (warn/fail path tests) and both nits are addressed: node engines, missing git/pnpm/gh, non-zero tool, pending migration, newer format, config error, restart failure/marker, hooksPath ok are all tested. Scope respected (touches list, dist committed).
- 2026-12-03 23:56 review approved (round 2), waiting for your merge
- 2026-12-03 23:56 PR https://github.com/assisrafael/agentic-software-factory/pull/98 labeled approved
- 2026-12-03 23:56 PR https://github.com/assisrafael/agentic-software-factory/pull/98 (approved) merged into main on GitHub
- 2026-12-03 23:56 done: PR merged by the dispatcher
- 2026-12-03 23:56 removed worktree <worktree>

## Result

Rework round 1: added tests for every warn/fail path (node engines, missing git/pnpm/gh, pending migration, newer format, config error, restart failure/marker, hooksPath ok, satisfies, checkGhAuth). Nits fixed: removed unused cwd; tools exiting non-zero now fail; claude_command is only looked up on PATH, not executed; a format version newer than the plugin now fails (previously reported ok). Full suite 418 pass, typecheck, lint, format ok.

## Review

### Round 1 (2026-12-03 23:50) - reviewer run 3f85844d

- **must-fix** `packages/sf/test/doctor.test.ts` Acceptance criterion 'each warning and failure path is reported' is not met: no test covers node not satisfying engines (fail), missing git/pnpm/gh (fail; only a missing claude_command is tested), a pending migration or unsupported format version (warn/fail), an unparsable config.yml (configError fail), the restart-failure (fail) and restart-marker (warn) paths, or the ok case for a repo with core.hooksPath=.githooks. Add tests for these (satisfies() and checkGhAuth() are exported and can be unit-tested; the rest via the fake-PATH runner).

- **nit** `packages/sf/src/doctor.ts:33` DoctorInput.cwd is declared but never used; remove it.

- **nit** `packages/sf/src/doctor.ts:94` A tool that exists but exits non-zero on --version (git, pnpm, gh, claude_command) is reported ok; only ENOENT counts as missing. Also 'claude_command --version' executes whatever the configured command is (e.g. the smoke fake agent), which may not understand --version.

**Verdict: changes_requested** (79578f1)

### Round 2 (2026-12-03 23:56) - reviewer run 1ddb0d09

**Verdict: approved** (8ed937c)
