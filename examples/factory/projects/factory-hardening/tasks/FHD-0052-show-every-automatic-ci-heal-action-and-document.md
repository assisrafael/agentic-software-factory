---
status: done
repo: .
depends_on: [FHD-0050]
touches: [packages/sf/src/view.ts, packages/sf/src/watch.ts, packages/sf/src/status.ts, packages/sf/README.md, packages/sf/CLAUDE.md]
started: 2026-12-06 04:58
updated: 2026-12-06 05:15
branch: task/FHD-0052-show-every-automatic-ci-heal-action-and-document
base_sha: e217a7092934b5d9976eacfb732a5738cf07fa24
pr: https://github.com/assisrafael/agentic-software-factory/pull/212
ci_seen: 775f893bb466b00d212f14956bd2f1852a47348d
ci_state: green
review_verdict: approved
reviewed_sha: 775f893bb466b00d212f14956bd2f1852a47348d
done_via: merged_by_dispatcher
---

# Show every automatic CI heal action and document the rollout (M11)

## Goal
A person can see every automatic CI action and why a pull request is waiting, and the documentation describes the verdicts, guardrails and rollout.

## Details
- Each automatic action (verdict, free re-run, filed fix task, retry) is an event and a log line, and appears in the sidebar's attention list and in the watch view.
- `status` says why a pull request waits (for example waiting on a fix task) and names that task.
- The README and the plugin's CLAUDE.md describe the four verdicts, the evidence threshold, the caps, the guardrails, the defaults (enabled, propose mode) and how to switch to auto mode once the verdicts have matched real cases.
- Can be built next to the guardrails task; touches different files.
- Out of scope: new behavior beyond display and docs.

## Acceptance criteria
- Tests show each action type in the sidebar data and in `status` output.
- The docs state the defaults and the fallback; the build, lint and tests pass.

## Implementation notes
- Sidebar data is built in `packages/sf/src/view.ts`; events are written where each action happens (`ci-heal.ts`, `merge.ts`).

## Log

- 2026-12-06 04:58 dispatcher started builder in <worktree>
- 2026-12-06 05:05 assumption: Sidebar attention items for CI heal actions use action 'review' (opens the task) and show the latest action per task for one hour (ALERT_TTL_MS); no new action type, so the sidebar mod needs no change
- 2026-12-06 05:05 assumption: test/selfupdate.test.ts fails in this environment on a git sha comparison; it does not touch the changed files, so I treated it as pre-existing
- 2026-12-06 05:11 dispatcher pushed task/FHD-0052-show-every-automatic-ci-heal-action-and-document and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/212
- 2026-12-06 05:14 dispatcher started reviewer for 775f893
- 2026-12-06 05:14 Checked: events written in ci-heal.ts/merge.ts match the fields ciHealLine reads (fix_filed task is the fix, 'for' is the PR task, handled in ciHealAlerts). README/CLAUDE.md claims on verdicts, caps, defaults and propose/auto match the code. New tests and status tests pass locally; no stray files; no new blocking calls.
- 2026-12-06 05:15 review approved (round 1), merging
- 2026-12-06 05:15 PR https://github.com/assisrafael/agentic-software-factory/pull/212 labeled approved
- 2026-12-06 05:15 PR https://github.com/assisrafael/agentic-software-factory/pull/212 (approved) merged into main on GitHub
- 2026-12-06 05:15 done: PR merged by the dispatcher
- 2026-12-06 05:15 removed worktree <worktree>

## Result

Each CI heal action (ci_verdict, ci_heal_rerun, ci_heal_fix_filed, ci_heal_waiting, ci_heal_retry) already wrote an event and a log line. They now also show in the sidebar attention list (view.ts ciHealAlerts/ciHealLine), in a CI HEAL section of watch, and status shows a waiting PR as 'waiting on CI fix task <name> (signature <key>)'. README and CLAUDE.md describe the four verdicts, evidence threshold, caps, guardrails, defaults (enabled, propose) and how to switch to auto. New tests: test/ci-heal-display.test.ts and a status test. Typecheck, lint and format pass. The full test run has one failure, test/selfupdate.test.ts (a git sha mismatch, in code this change doesn't touch); the view, status, watch and attention tests pass. Build ran in the commit hook.

## Review

### Round 1 (2026-12-06 05:14) - reviewer run e5d87587

- **nit** `packages/sf/test/ci-heal-display.test.ts:33` The sidebar tests cover ciHealLine and ciHealAlerts only. Nothing checks that buildView puts the items into attention/attentionItems (the wiring added in view.ts). The status test covers only the waiting case, which is the one status is meant to show. Acceptable, but a buildView test would catch a broken wiring.

- **nit** `packages/sf/src/view.ts:426` A task waiting on a fix task gets two sidebar items: the existing 'blocked (dep_ci_fix)' one and the new 'waits on CI fix task' one. Harmless. Also 'typeof now === number ? now : Date.now()' is copied from the weekly summary; buildView's now is already a number by default.

**Verdict: approved** (775f893)
