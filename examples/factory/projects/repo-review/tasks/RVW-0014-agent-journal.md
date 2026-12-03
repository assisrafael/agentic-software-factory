---
status: todo
repo: .
depends_on: [RVW-0002]
touches: [packages/sf/src/journal.ts, packages/sf/src/agent-cli.ts, packages/sf/build.mjs, packages/sf/src/pass.ts, packages/sf/src/lib.ts, packages/core/src/tasks/, packages/sf/README.md, packages/sf/test/]
---

# Agent journal and the shared agent-CLI library

## Goal
An agent reports through an append-only journal bound to its own task; only the dispatcher turns journal entries into changes of the task file. The role CLIs of RVW-0015 and RVW-0017 are thin wrappers over what this task builds.

## Details
Step 2 of the writer chain (RVW-0002 write module, this task, RVW-0015 builder/reviewer/resolver CLIs, RVW-0017 planner CLI, GOV-0002 enforcement). The journal is append-only, so it needs no lock, survives a crashed agent, and shows progress while the agent runs.

- **Location:** `.dispatcher/journal/<task>.jsonl`, outside the worktree (it must never be committed on a task branch).
- **Binding by environment:** the dispatcher starts each agent with `FACTORY_TASK`, `FACTORY_ROLE` (`builder|reviewer|resolver|planner`), `FACTORY_RUN` (the run id) and `FACTORY_JOURNAL` (the path). A CLI built on this library takes the task from `FACTORY_TASK`, never from an argument, so an agent cannot name another task or project.
- **Library (`agent-cli.ts`):** parses a verb and its flags, checks the verb against the role's allow-list, validates and caps the entry (line and text size, allowed fields), appends one JSON line with a timestamp and the run id, and prints a one-line answer or a clear refusal. Long text is read from stdin. It exposes the allow-list as a table per role so each role CLI declares its verbs in one place.
- **Entry types:** `log`, `assumption`, `finding` (severity `must-fix|nit|info`, optional file and line, text), `verdict` (`approved|changes_requested`, reviewed sha), `result` (summary, PR url), `blocked` (reason). Unknown types and fields are rejected by the CLI and, if they still reach the file, ignored and counted by the dispatcher.
- **Consolidation:** the dispatcher reads each journal from its stored byte offset during every pass and when the agent exits (final sweep), validates the entries again and applies them through the write module of RVW-0002: `log` to `## Log`, `finding` and `verdict` to `## Review` and `review_verdict`/`reviewed_sha`, `result` to `## Result`, `blocked` to status and the reason. The offset is stored per task so a replay never applies an entry twice.
- **Validation at consolidation:** a `verdict` is honored only for the running reviewer's task and the sha it was started on; `result` and `blocked` only from the builder the dispatcher started; entries with another run id are dropped and logged. Text passes through the secret redaction of GOV-0009 when that exists.
- **Dispatcher stopped:** journals accumulate and are consolidated on the next start. A finished task's journal is archived or deleted by the same rule as the logs (GOV-0008).
- **Build:** `build.mjs` can emit one entry point per role CLI from the shared library (the role CLIs themselves arrive in the next tasks); this task adds a generic `dist/agent.mjs <role> <verb>` used by its tests.

## Acceptance criteria
- Tests: entries of every type are applied once, in order, to a fixture task file; a second pass does not duplicate them; a verdict for another task, sha or run is rejected and logged; an oversize or unknown entry is refused by the CLI and, written by hand, dropped and counted by the dispatcher; a journal left by a killed agent is consolidated.
- The CLI refuses a verb outside the role's allow-list, and ignores any task name passed as an argument (the environment wins).
- The CLI works from a worktree with only the `FACTORY_*` variables set.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
