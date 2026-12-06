---
id: FHD
status: active
priority: critical
repos: [/root/workspace]
merge: auto
change: 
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
6. **Docs and governance** (the 22 doc mismatches, the human task for the S1 wording above, `doctor` warnings, pin the Claude CLI in CI, as an agent task whose PR the owner merges). Last, so the docs describe the final behavior.

## Repos and stack
`/root/workspace` only: TypeScript in `packages/sf/src` and `packages/core/src`, tests under `packages/*/test`, committed `dist/`, docs in `docs/` and the package READMEs. Most tasks touch `packages/sf/src` and `packages/core/src`, which `CLAUDE.md` calls human-only.

## Decisions
- One combined project, not six: chosen by the user. Milestones carry the report's grouping (ENG, DLV, OPS, CST, UX, DOC) in this order.
- Priority `critical`: the user took the recommendation, because milestone 1 fixes bugs that waste the other projects' runs.
- `merge: auto`: chosen by the user. Only the default `merge.protected_paths` (`.github/`, `.githooks/`, `package.json`, the lockfile, `CODEOWNERS`, `.oxlintrc.json`) wait for a human merge; see the next decision.
- S1: the user does not want `packages/*/src/**` or `docs/**` in `merge.protected_paths`; `config.yml` stays as it is. The dispatcher may therefore merge reviewed FHD PRs that touch them under `merge: auto`. The mismatch with `CLAUDE.md` and `.github/CODEOWNERS` (which call those paths human-only) is resolved on the documentation side: an agent task in milestone 6 amends the wording of `CLAUDE.md`, `.github/CODEOWNERS` and `docs/GUARDRAILS.md` so they say what the config enforces. The PR touches `.github/`, a protected path, so the owner reviews and merges it; the agent never merges it and never changes a `CODEOWNERS` entry.
- Making the `security` CI job a required status check (S6, FHD-0037) is declined for now, by the user. The task is cancelled; the job stays optional (`docs/GUARDRAILS.md` gaps 7 and 8 stay open).
- Human-only paths mean the owner decides and merges, not that a person implements: FHD-0035 and FHD-0036 are agent tasks whose PRs wait for the owner's merge.
- The immediate recovery of GOV-0010 (blocked only because of E1) is a manual step, not a task.
- Each task cites its finding ids from the report, and a task that changes behavior updates the README or doc that describes it in the same change (this keeps milestone 6 short).
- The review report is `projects/factory-hardening/review-report.md`, next to this file. The planner reads it and copies each finding's evidence (file:line), proposed fix and effort into the Details of the task that handles it, so a builder needs only its task file. The report stays in the project folder as the record of the review: it is not deleted after planning.

## Open questions
- [x] Where the report lives: decided, see Decisions (in the project folder, kept).

## Change 2026-12-05: CI self-healing

### Goal
A task blocked by red CI that its own PR did not cause no longer waits for a person. The dispatcher (deterministic code, no LLM in the decision) tells apart four kinds of red CI and acts on each: **infra** (a non-code error, e.g. the `pnpm audit` 403 from the npm registry), **flaky** (the same job on the same SHA passes on a re-run), **main-red** (the same check and test fail on `origin/main` or on another open PR, and the failing file is not in this PR's diff) and **real** (everything else: goes to a person, as today). Observable: for the motivating case (a SHA-dependent assertion in `async-twins-resolver.test.ts` that put ASY-0013 and SBUX-0014 at `ci_limit` on 2026-12-05) the dispatcher files one fix task, the two PRs wait on it without spending rounds, and they are retried by themselves once it is done; a real failure still blocks exactly as before. Every automatic action is logged and visible in the sidebar's attention list.

### Non-goals
- Letting a model decide whether red CI is flaky, infra or main-red. The classification is code; a partial match (e.g. a known test with a new name, or a failure in a file the PR touched) is `real` and goes to a person.
- Healing security findings: gitleaks, `pnpm audit` findings at high level and CodeQL alerts are never auto-fixed. Only an infra error (such as the audit endpoint's 403) may be re-run.
- Changing the CI workflows, `merge.protected_paths`, the lockfile or `package.json` through a heal task.
- Changing what `ci.max_rounds` counts for a real failure, or the builder/reviewer agents' CLIs.
- Fixing flaky tests in bulk: one heal task per failure signature, each reviewed on its own.

### Milestones
7. **Classifier (read-only).** A function that takes a red PR's failed checks and returns `infra | flaky | main-red | real` with its evidence: the failing check and test names parsed from the CI log (the signature: check plus test name), the result of the same check on the latest `origin/main` run, the same signature on other open PRs, whether the failing file is in the PR's diff, and whether a re-run of the same SHA flipped. It extends the one re-run that `sendBackRed` already does before counting a round (`merge.ts`). No behavior change yet: it only logs its verdict on each `ci_limit` block and in the event stream, so its accuracy can be checked against real cases first. No dependency.
8. **Free re-runs and the `ci_heal` config.** Infra and flaky verdicts re-run the failed jobs without counting a CI round, up to a small cap. `recovery.ci_heal` is added to the config defaults and `config.example.yml`: `enabled` (default `true`), `mode: propose | auto` (default `propose`), `daily_limit`, `max_reruns`. Depends on 7.
9. **Fix task from a template.** For a main-red verdict (or a flaky one confirmed by a flipped re-run) that meets the evidence threshold, the dispatcher files one ad hoc "fix CI" task per signature from a fixed template (signature, links to the red runs, the logs, scope rules), critical priority, one open task per signature. In `propose` mode the task is filed `blocked` for a person to release; in `auto` mode it is `todo`. The affected PRs get `blocked_dep` on it instead of spending rounds, and when it is `done` they are retried once with `--reset-rounds`, at most once per task and signature. Depends on 8.
10. **Guardrails on the fix.** The mechanical diff scan (a lint-style check the reviewer rule also cites): added `.skip`, `.only`, a deleted test, a raised timeout or a loosened assertion fails the fix PR. A heal task's PR may not touch `merge.protected_paths`; one that touches `packages/*/src` gets `merge: manual`, a test-only one may use the project's `merge: auto`. A heal PR that goes red opens the existing circuit breaker. The builder and reviewer rules gain the heal-task section. Depends on 9.
11. **Visibility and docs.** Every automatic action (verdict, re-run, filed task, retry) is an event and a log line, and shows in the sidebar's attention list and in `watch.mjs`; `status` says why a PR waits. README and `packages/sf/CLAUDE.md` describe the verdicts, the guardrails and the rollout (`enabled` defaults to `true` and `mode` to `propose`; `mode: auto` is one config change once the verdicts have matched real cases). Depends on 9; can run next to 10.

### Repos and stack
This repository: TypeScript in `packages/sf/src` (`merge.ts` for `sendBackRed`, `ci.ts` for the CI readers and re-runs, `pass.ts` for `blocked_dep`, `agents/run.ts` for the circuit breaker, `view.ts` for the sidebar data), tests under `packages/sf/test`, the config defaults and `config.example.yml`, the builder and reviewer rules in the plugin's `rules/`. The failing check and test names come from `gh run view --log-failed` and the check results through the existing `ci.ts` readers; the `origin/main` result comes from the latest completed run of the same workflow on the base branch.

### Decisions
- The self-healing is code, not a model: the classifier, the evidence threshold, the caps and the unblocking are deterministic and auditable. The LLM only writes the fix (builder) and judges it (reviewer): the user agreed to this split.
- Healing triggers only on evidence: the same signature on `origin/main` or on at least 2 open PRs, or a re-run of the same SHA that flips the result. One red PR with nothing else to go on stays with a person.
- Start enabled, in `propose` mode: the user first chose `mode: auto`, then, after the risk of an unchecked classifier driving a builder with no person in the loop was explained, chose `propose` as the default (recommended). The dispatcher classifies, re-runs and files the fix task, and a person releases it before a builder starts. `mode: auto` is one config change once the verdicts have matched real cases. No review gate between the classifier and the fix-task filing is needed, since `propose` is that gate. The guardrails apply in both modes: the evidence threshold, the caps (one open task per signature, the daily limit, one retry per task and signature), the diff scan, the path limits, `merge: manual` for `src` changes and the circuit breaker.
- Caps (values are a first guess, tunable): one open heal task per signature, `daily_limit` of 3 filed tasks factory-wide, one automatic retry per blocked task per signature, so nothing can loop.
- The `ci_limit` block itself stays: a heal does not change what a real failure does. It only prevents the block for a failure the PR did not cause.
- Heal tasks are ad hoc tasks (not a new project), critical priority, so they start ahead of the work they unblock.
- Security findings are never auto-fixed; the only automatic action on them is a re-run when the cause is infra (a 403 or a network error from the advisory endpoint).
- Merge mode: a heal PR touching `packages/*/src` is `merge: manual` (in line with the reviewer-plus-owner control CLAUDE.md names for `src`); test-only fixes follow the project's `merge: auto`.

### Open questions

## History
- 2026-12-04 17:24 status: planning
- 2026-12-04 17:24 planner started
- 2026-12-04 17:28 planner wrote 37 task(s) (FHD-0001-agent-start-is-atomic-and-exclusive-e1 .. FHD-0037-owner-make-the-security-check-required-s6); project paused: inspect the tasks, then `project resume FHD`
- 2026-12-04 18:00 status: active
- 2026-12-05 22:38 change approved
- 2026-12-05 22:39 planner started
- 2026-12-05 22:40 planner wrote 5 task(s) (FHD-0048-ci-failure-classifier-that-only-logs-its-verdict .. FHD-0052-show-every-automatic-ci-heal-action-and-document); project paused: inspect the tasks, then `project resume FHD`
- 2026-12-05 22:41 status: active
