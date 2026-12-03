---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/sf/src/doctor.ts, packages/sf/commands/, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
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
