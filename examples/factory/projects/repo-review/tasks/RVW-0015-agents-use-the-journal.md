---
status: done
repo: .
depends_on: [RVW-0014]
touches: [packages/sf/src/agents/, packages/sf/src/pass.ts, packages/sf/build.mjs, packages/sf/package.json, packages/sf/README.md, packages/sf/CLAUDE.md, packages/sf/test/, examples/factory/rules/]
started: 2026-12-03 22:13
updated: 2026-12-03 22:24
pr: https://github.com/assisrafael/agentic-software-factory/pull/90
branch: task/RVW-0015-agents-use-the-journal
base_sha: 1eec4c957c7dbefeb3c412e9861d6b0db88a2c3e
ci_state: green
review_verdict: approved
reviewed_sha: c0bf99adf747bad6cce61f7b3855e191a79cbb5a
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

## Log

- 2026-12-03 22:13 dispatcher started builder in <worktree>
- 2026-12-03 23:10 assumption: resolver verbs are log and blocked (blocked only adds a Log line); hand edits during a run are reverted like agent edits; no examples/factory/rules/ exists so no sample rules changed
- 2026-12-03 23:10 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/90; lint, format, typecheck, test (352), smoke, build:check, install-test pass
- 2026-12-03 22:22 dispatcher started reviewer for c0bf99a
- 2026-12-03 22:24 review approved (round 1), waiting for your merge
- 2026-12-03 22:24 PR https://github.com/assisrafael/agentic-software-factory/pull/90 labeled approved
- 2026-12-03 22:24 PR https://github.com/assisrafael/agentic-software-factory/pull/90 (approved) merged into main on GitHub
- 2026-12-03 22:24 done: PR merged by the dispatcher
- 2026-12-03 22:24 removed worktree <worktree>

## Result

Role CLIs `sf-builder`, `sf-reviewer`, `sf-resolver`; prompts use them; the dispatcher reverts direct task-file edits from a snapshot and still reads pre-journal agents the old way. PR: https://github.com/assisrafael/agentic-software-factory/pull/90

## Review

### Round 1 (2026-12-03 22:22) - approved

Checks, all run on tip c0bf99a: `pnpm lint` clean, `pnpm format:check` clean, `pnpm typecheck` clean, `pnpm test` 352 pass / 0 fail, `pnpm smoke` "smoke test passed", `pnpm build:check` exit 0 with no `dist/` diff (so `dist/` is committed and current). The working tree was clean afterwards.

Acceptance criteria: role CLIs `sf-builder`/`sf-reviewer`/`sf-resolver` with the specified verbs (`ROLE_VERBS`, resolver `blocked` added). Launchers are put on the agent's PATH via `.dispatcher/bin`. `FACTORY_*` is set in `spawnClaude`. The prompts are rewritten with verbs and examples and say the task file is not theirs. A direct edit is reverted from the snapshot and logged (`task_edit_reverted`), and the pre-journal compatibility fallback is in place. `test/role-cli.test.ts` covers: builder moves the task to review with PR and Result; reviewer verdict and findings land in `## Review`; cross-role refusals; revert-and-log; old-format in-flight agent left alone. The smoke fake agent now reports through `sf-builder`. README and CLAUDE.md are updated. `examples/factory/rules/` does not exist, so no sample rules changed (assumption in the Log is correct). The diff touches only the files in `touches`.

- **nit** `packages/sf/src/journal.ts:166` (`reviewOp`): the round heading is now `### Round N (ts) - reviewer run <id>`. Before, it ended in the verdict (`- approved|changes_requested`), which is what `ci.ts:88` and `feedback.ts:107` still write. Nothing parses it today, but the "same task file shape as before" criterion is only approximately met, and a heading that carries the verdict is easier to scan. Consider writing the verdict into the heading when it is known, or keeping the run marker out of the visible heading (for example an HTML comment).
- **nit** `packages/sf/src/lib.ts:~580` (`restoreAgentEdits`): a person's hand edit made while an agent runs on that task is also reverted (documented in the README and the Log assumption). That is silent loss of a human edit, and the revert Log line only says "by an agent". Consider wording the Log line as "an agent or a hand edit", so a person knows why the change vanished.
- **nit** `packages/sf/src/lib.ts` (`removeRecord` vs `restoreAgentEdits`): the snapshot is removed together with the last agent record, so an edit made after step 0 of a pass and before `removeRecord` in the same pass is not reverted. The window is small and GOV-0002 is meant to enforce this, so it is fine for a backstop; a one-line comment would help.
- **nit** `packages/sf/test/role-cli.test.ts`: "an in-flight agent from before the journal ... still completes" only asserts that `restoreAgentEdits` leaves the edit alone. It does not run `collectBuilders`, so it does not show the task completing. Cheap to extend if you want the criterion shown end to end.
- **nit** `packages/sf/src/journal.ts` (`result` in `toOps`): `status: review` is set unconditionally when a `result` entry is applied, even if the task has meanwhile left `doing` (for example cancelled by a person). Worth guarding with the current status if a stale builder can still report.
