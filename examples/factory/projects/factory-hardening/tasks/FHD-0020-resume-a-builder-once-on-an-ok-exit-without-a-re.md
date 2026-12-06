---
status: done
repo: .
depends_on: [FHD-0016]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/run.ts, packages/sf/src/pass.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 23:17
updated: 2026-12-04 23:29
branch: task/FHD-0020-resume-a-builder-once-on-an-ok-exit-without-a-re
base_sha: 39594c184639cb664e272041e0eee5a28295fa2e
pr: https://github.com/assisrafael/agentic-software-factory/pull/136
ci_seen: 3bf8229b867066c13c4331bc125e2da13fcae61b
ci_state: green
review_verdict: approved
reviewed_sha: 3bf8229b867066c13c4331bc125e2da13fcae61b
done_via: merged_by_dispatcher
---

# Resume a builder once on an ok exit without a result (E11)

## Goal
A builder that ends `ok` without calling `sf-builder result` or `blocked` is resumed once instead of being blocked outright. Finding E11.

## Details
3 `no_result` builder outcomes (events); KGR-0008 Log 04:06: "The force-push was denied, so nothing is published and I have not reported a result". When the run class is `ok` but no `result` or `blocked` arrived, resume the same session once with `claude -p --resume <session_id>` (the id is in `.out.json`) and a one-line nudge: call `sf-builder result` or `sf-builder blocked`. Count it (a `resume` field, already in the registry for another purpose? check `core/src/tasks/fields.ts` and reuse or add a distinct field), so a second failure blocks as today. Same worktree, same role CLI environment and guard rules; the resumed run is recorded as its own run with events. Document in README ("Self-healing").

## Acceptance criteria
- Tests with the fake agent: first exit without result triggers one resume that reports; a second exit without result blocks; a normal run does not resume.
- README documents it. All repo checks pass.

## Log

- 2026-12-04 23:17 dispatcher started builder in <worktree>
- 2026-12-04 23:24 decision: Used a new field 'nudged' (not 'resume', which means a paused project's builder continues); cleared when the task reaches review.
- 2026-12-04 23:24 dispatcher pushed task/FHD-0020-resume-a-builder-once-on-an-ok-exit-without-a-re and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/136
- 2026-12-04 23:26 dispatcher started reviewer for 3bf8229
- 2026-12-04 23:28 typecheck, lint, format:check, test (578 pass), build:check and smoke all pass; dist/ is current; git status clean. Acceptance criteria met: resume once with --resume <session_id>, second exit blocks, normal run not resumed, README Self-healing and docs/FIELDS.md updated, new distinct field 'nudged'. Note: touches packages/core/src and docs/ (human-only paths per CODEOWNERS) for the field registry, which the task's Details explicitly asks to check/add.
- 2026-12-04 23:28 review approved (round 1), merging
- 2026-12-04 23:28 PR https://github.com/assisrafael/agentic-software-factory/pull/136 labeled approved
- 2026-12-04 23:29 PR https://github.com/assisrafael/agentic-software-factory/pull/136 (approved) merged into main on GitHub
- 2026-12-04 23:29 done: PR merged by the dispatcher
- 2026-12-04 23:29 removed worktree <worktree>

## Result

A builder that ends ok without calling result/blocked is now resumed once via claude -p --resume <session_id> (id from .out.json) in the same worktree with the same role env and guards; the resumed run is its own run, the first is recorded with outcome no_result_resumed. New field 'nudged' (registry, docs/FIELDS.md) counts it; a second exit without a status blocks as before. README Self-healing updated. Tests in pass.test.ts: first exit resumes (and passes --resume), second blocks, a run that reported does not resume. Checks: typecheck, lint, format:check, test (578 pass), build:check, smoke all pass.

## Review

### Round 1 (2026-12-04 23:28) - reviewer run 0b5e9abf

- **nit** `packages/sf/src/projects.ts:144` 'nudged' is only cleared when the task reaches review. After a second no-result exit blocks the task, 'task retry' (and a transient-failure retry to todo) leaves nudged=true, so the retried builder that again ends ok without reporting is blocked with no resume. Consider clearing 'nudged' in retryTask (RETRY_CLEARED) or when a new builder starts; not required by the acceptance criteria.

- **nit** `packages/sf/test/pass.test.ts:112` Tests do not assert that the first run is recorded with outcome 'no_result_resumed' (events) nor that the 'nudged' field is cleared on reaching review (the review test only checks it is not set).

**Verdict: approved** (3bf8229)
