---
status: todo
repo: .
depends_on: [RVW-0005]
touches: [packages/sf/src/human.ts, packages/sf/src/agents/planner.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# A human task's check command must match an allow-list

## Goal
Gap in docs/GUARDRAILS.md (new): planner-written shell commands run only if they are known to be read-only probes.

## Details
After RVW-0005 a check runs only for an active project, but it is still arbitrary `/bin/sh -c` text written by an LLM and run unattended with the operator's `HOME`.

- New `human.check_allow` (list of command prefixes; default `gh api`, `gh repo view`, `gh run list`, `git ls-remote`, `test `, `[ `, `curl -fsS`, `dig`, `nslookup`) and a rule that a check may not contain `;`, `&&`, `||`, backticks, `$(`, redirections or pipes to anything except `grep`, `jq`, `head`, `wc`.
- A non-matching check does not run: one Log line says so and the task shows "check not allowed: close it with /sf:task:done" in NEEDS YOU.
- The planner prompt and README list the allowed forms.

## Acceptance criteria
- Tests: allowed probes run, a command with `rm`, `;` or `$(` is refused, the Log line appears once.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
