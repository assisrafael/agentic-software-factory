---
status: todo
repo: .
depends_on: [RVW-0015, RVW-0017]
touches: [packages/sf/src/agents/, packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/core/src/tasks/, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# Agents can only reach the control folder through their role CLI

## Goal
A builder, reviewer, resolver or planner cannot approve, merge, reschedule or edit any task or project other than through its role CLI, which is bound to its own task or project.

## Details
RVW-0015 and RVW-0017 give each role a CLI and make the dispatcher ignore agent edits of the task file. Until now the rule "an agent does not edit the control folder" is still a prompt instruction plus a revert after the fact. This task enforces it before the fact and tests the bypasses. Re-read the results of RVW-0015 and RVW-0017 first; shrink or close parts they already cover.

- **Tool permissions:** start each `claude -p` agent with deny rules for writing under the control folder (`projects/`, `tasks/`, `config.yml`, `.dispatcher/`) and for running the engine's own commands (`dispatch.mjs`) and the other roles' CLIs, while allowing its own role CLI. First verify the exact syntax and what the installed `claude` supports (`--disallowedTools` or a per-run settings file with path and command patterns); document what is and is not enforceable.
- **Read-only task file while an agent runs:** the dispatcher sets the task file to mode 444 for the run and restores it after (it writes by rename into the folder, so the write module of RVW-0002 is not blocked).
- **Per-role registry:** one table of the verbs and fields each role may use (builder: `log`, `assumption`, `result`, `blocked`; reviewer: `finding`, `verdict`; resolver: `log`, `blocked`; planner: `task add`, `log`), shared by the CLIs, the consolidation and the tests, and described in `docs/GUARDRAILS.md` (replacing the gap about prompt-only rules).
- **Backstop:** the snapshot-and-revert of RVW-0015 stays: any change to a control field made outside the CLI is reverted and logged with the field and the agent.
- **Isolation note (design only):** a short section in `docs/GUARDRAILS.md` on what these layers cannot stop (the agent runs as the dispatcher's OS user and has Bash) and what would (a separate user or a sandbox or container per agent), with the cost. No code for it in this task.

## Acceptance criteria
- Tests with a fake agent: writing `review_verdict: approved` or `status: done`, editing `depends_on`, `merge:` or another task's file, running `dispatch.mjs`, or running another role's CLI is refused or reverted and logged; the allowed verbs pass.
- The task file is read-only during a run and writable again after it, also after the agent is killed.
- `docs/GUARDRAILS.md` states what is enforced, what is only detected and what is not covered.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
