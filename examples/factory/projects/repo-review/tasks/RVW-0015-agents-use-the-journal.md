---
status: todo
repo: .
depends_on: [RVW-0014]
touches: [packages/sf/src/agents/, packages/sf/src/pass.ts, packages/sf/build.mjs, packages/sf/package.json, packages/sf/README.md, packages/sf/CLAUDE.md, packages/sf/test/, examples/factory/rules/]
---

# Builder, reviewer and resolver each get their own CLI and stop editing the task file

## Goal
The builder, reviewer and resolver report through a CLI tuned to their role (`sf-builder`, `sf-reviewer`, `sf-resolver`), and the dispatcher stops reading agent edits of the task file.

## Details
Step 3 of the writer chain (see RVW-0014). Each role CLI is a separate entry point over the shared library, so it has a small `--help`, a one-line prompt per agent, and a command pattern that can be allowed for that role alone (GOV-0002).

- **Verbs per role:**
  - `sf-builder`: `log`, `assumption`, `result` (summary and PR url), `blocked`.
  - `sf-reviewer`: `finding` (severity, file, line, text), `verdict` (approved or changes_requested, for the sha it was started on). The review text stays free-form markdown inside a `finding` or a `text` entry, so long reasoning is not lost.
  - `sf-resolver`: `log`, `blocked`.
- **Environment:** `startBuilder`, `startReviewer` and the resolver start set `FACTORY_TASK`, `FACTORY_ROLE`, `FACTORY_RUN` and `FACTORY_JOURNAL` and put the role CLI on the agent's `PATH` (or give its full command in the prompt).
- **Prompts:** replace "edit status, pr, updated, Log and Result in the task file" with the role's verbs and an example per verb; the prompts say the task file is not theirs to edit.
- **Dispatcher:** after an agent exits, read the journal (RVW-0014) instead of re-reading control fields from the task file; stop trusting `review_verdict`, `status` and `pr` written by an agent. A task file the agent did edit is restored from the snapshot taken at start and the edit is logged (a backstop; GOV-0002 adds the enforcement).
- **Compatibility:** an agent that already runs (started before the upgrade) and writes the file the old way is still read once, so in-flight tasks are not stranded; remove this fallback one release later.
- **Docs:** `packages/sf/README.md` (task format and agents), `packages/sf/CLAUDE.md`, and the sample rules.
- **Not needed:** the scout is read-only and only answers; the dispatcher writes its `touches`. The planner's CLI is RVW-0017.

## Acceptance criteria
- Tests: a fake builder that only calls `sf-builder` moves its task to `review` with the PR and Result filled; a fake reviewer's `verdict` sets `review_verdict` and its findings land in `## Review`; `sf-reviewer` refuses `result` and `sf-builder` refuses `verdict`; an agent that edits the task file directly has the edit reverted and logged; an in-flight task from the old format still completes.
- A dry run of a full builder-then-reviewer cycle on the sample factory produces the same task file shape as before.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
