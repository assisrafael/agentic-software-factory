---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/resolver.ts, scripts/, .github/workflows/ci.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# Every commit on a task branch says which task and agent made it

## Goal
Gap 10 of docs/GUARDRAILS.md: provenance is in the commit, not only in `events.jsonl`.

## Details
- The builder and resolver prompts require two trailers on every commit: `Factory-Task: <task name>` and `Factory-Agent: <kind>; model=<model>; effort=<effort>` (the dispatcher fills the values into the prompt).
- A CI step (a small script under `scripts/` with a test) checks, for pull requests from `task/*` branches, that every non-merge commit has `Factory-Task` equal to the branch's task name; other branches are not checked.
- Document it in the README ("Builders") and docs/GUARDRAILS.md.

## Acceptance criteria
- A test of the prompts shows the trailers; a test of the checker covers a commit with, without and with a wrong trailer.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
