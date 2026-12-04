---
id: FHD
status: draft
priority: critical
repos: [/root/workspace]
merge: auto
---

# factory-hardening

## Goal
Every verified finding of the factory review of 2026-12-04 (report: `review-report.md` in this folder, findings E1-E15, W1-W11, M1-M10, U1-U10, C1-C22, S1-S6, O1-O4) is fixed or consciously declined, so that:
- no task ends in a wrong state because of the engine (a reviewer never races a live builder, agent snapshots never fail silently), `dispatch.mjs` JSON outputs parse, and a `repo:` given as a name works through review, resolve, cancel and finish;
- the engine, not the agent, does the deterministic delivery work (push, provenance trailers, format and build fixups, PR creation), and fewer CI send-backs come from those causes;
- an operator can retry, unblock, inspect, push and clean up a task with a command instead of editing task files or reading `.out.json` by hand;
- cost is recorded in dollars, agent prompts carry role digests instead of the whole README, and reviewers skip checks CI already passed;
- the sidebar, overlay and `status` show why a task is blocked and what to do next;
- the READMEs, TAXONOMY and GUARDRAILS match the code (the 22 mismatches in section 1 of the report).

## Non-goals
- A redesign of the dispatcher loop or the task file format.
- Moving live task state out of the shared checkout (O1/M10): plan it first, as its own change.
- Changes to the ruleset or branch protection beyond what a human task asks for.

## Milestones
1. **Engine correctness** (E1 atomic agent start, E2 metrics CLI as its own entry, E3 `repoOf` everywhere, reviewer waits for green CI, heartbeat during long passes, side-effect-free `dry-run` and `view`). No dependency; first, because every later task runs on this engine.
2. **Operator commands** (`task retry|unblock --reset-rounds`, `task show|logs`, `task set|review|push`, `gc`, `status --open|--json|--project`, `dispatch start|restart`, a human `task add` CLI). Depends on 1.
3. **Engine-owned delivery** (engine pushes and opens or updates the PR after `result`, per-repo `setup:` and `fixups:`, trailer template in worktrees, one diverged-branch push policy, resume a builder once on an `ok` exit without a result). Depends on 1; may use the commands of 2.
4. **Cost and signal** (record `cost_usd`, `budget.max_usd`, role rule digests, `reviewer.run_checks: when_no_ci`, CI triage with failing-step extraction and CodeQL alerts, generated and soft paths in overlap and re-review, self-update without drain, log noise and rotation). Depends on 1.
5. **Sidebar and status UX** (`blocked_detail` captured at the transition, overlay facts and actions, agent transcripts with retention, attention ranking and cheaper polling). Depends on 2.
6. **Docs and governance** (the 22 doc mismatches, the human task for the S1 wording above, `doctor` warnings, pin the Claude CLI in CI and make `security` required as human tasks). Last, so the docs describe the final behavior.

## Repos and stack
`/root/workspace` only: TypeScript in `packages/sf/src` and `packages/core/src`, tests under `packages/*/test`, committed `dist/`, docs in `docs/` and the package READMEs. Most tasks touch `packages/sf/src` and `packages/core/src`, which `CLAUDE.md` calls human-only.

## Decisions
- One combined project, not six: chosen by the user. Milestones carry the report's grouping (ENG, DLV, OPS, CST, UX, DOC) in this order.
- Priority `critical`: the user took the recommendation, because milestone 1 fixes bugs that waste the other projects' runs.
- `merge: auto`: chosen by the user. Only the default `merge.protected_paths` (`.github/`, `.githooks/`, `package.json`, the lockfile, `CODEOWNERS`, `.oxlintrc.json`) wait for a human merge; see the next decision.
- S1: the user does not want `packages/*/src/**` or `docs/**` in `merge.protected_paths`; `config.yml` stays as it is. The dispatcher may therefore merge reviewed FHD PRs that touch them under `merge: auto`. The mismatch with `CLAUDE.md` and `.github/CODEOWNERS` (which call those paths human-only) is resolved on the documentation side: a human task in milestone 6 asks the owner to amend the wording of `CLAUDE.md`, `.github/CODEOWNERS` and `docs/GUARDRAILS.md` so they say what the config enforces. No agent edits those wording changes on its own.
- The immediate recovery of GOV-0010 (blocked only because of E1) is a manual step, not a task.
- Each task cites its finding ids from the report, and a task that changes behavior updates the README or doc that describes it in the same change (this keeps milestone 6 short).
- The review report is `projects/factory-hardening/review-report.md`, next to this file. The planner reads it and copies each finding's evidence (file:line), proposed fix and effort into the Details of the task that handles it, so a builder needs only its task file. The report stays in the project folder as the record of the review: it is not deleted after planning.

## Open questions
- [x] Where the report lives: decided, see Decisions (in the project folder, kept).
