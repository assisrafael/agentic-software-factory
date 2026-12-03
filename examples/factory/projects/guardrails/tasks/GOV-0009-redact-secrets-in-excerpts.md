---
status: todo
repo: .
depends_on: []
touches: [packages/core/src/, packages/sf/src/ci.ts, packages/sf/src/feedback.ts, packages/sf/src/agents/run.ts, packages/sf/test/]
---

# Secrets never get copied from agent output into task files

## Goal
Gap 8 of docs/GUARDRAILS.md: log excerpts the dispatcher writes into committed task files are scrubbed.

## Details
The dispatcher copies text from outside into task files: the tail of a failed CI log (`ciEntry`), PR feedback, agent error messages. Task files are committed.

- A `redact(text)` helper (core) that replaces common token shapes (`ghp_`, `github_pat_`, `gho_`, `sk-ant-`, `AKIA...`, `-----BEGIN ... PRIVATE KEY-----` blocks, `Authorization: Bearer ...`, values of env names ending `_TOKEN`/`_SECRET`/`_KEY` present in the process environment) with `[redacted]`.
- Apply it to every excerpt written by `ci.ts`, `feedback.ts`, the run classifier messages and Log lines built from stderr.

## Acceptance criteria
- Tests for each token shape and for an environment-value match; an excerpt with a token is stored redacted.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
