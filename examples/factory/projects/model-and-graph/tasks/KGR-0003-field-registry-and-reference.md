---
status: done
repo: .
depends_on: []
touches: [packages/core/src/tasks/, packages/sf/src/lib.ts, scripts/, docs/FIELDS.md, docs/TAXONOMY.md, packages/core/test/, packages/sf/test/]
started: 2026-12-04 03:25
updated: 2026-12-04 03:31
branch: task/KGR-0003-field-registry-and-reference
base_sha: a90e8bcd3e74fdeafafbc0ee215c8873ade3f57d
pr: https://github.com/assisrafael/agentic-software-factory/pull/106
ci_state: green
ci_rerun_sha: 3ffa59439aa35c9b2f5db8e2e2577691202c20a3
ci_rerun_at: 1796354754248
review_verdict: approved
ci_round: 1
rework_reason: ci
reviewed_sha: 07038870acb7d532d90296670d7595955cde80fd
---

# A registry of every frontmatter field and event type, and a generated reference

## Goal
Taxonomy gaps 4 and 6: the vocabulary lives in one place the engine, the docs and the linter share.

## Details
- Core gets `FIELDS` (name, type, allowed values, owner: human | dispatcher | agent, written by, description) for task and project frontmatter, and a typed `EVENT_TYPES` list used by `event()`.
- Cover every field found in the code today (`retries`, `retry_after`, `review_retries`, `scouted`, `feedback_threads`, `ci_state`, `ci_round`, `ci_rerun_sha`, `conflict_round`, `rework_reason`, and the rest).
- `scripts/gen-fields-doc` writes `docs/FIELDS.md` from the registry; a test fails when the file is stale.

## Acceptance criteria
- A test fails when a field written by `setFields` in `packages/sf/src` is not in the registry (static scan of the calls).
- `docs/FIELDS.md` is generated and checked.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 03:21 dispatcher started builder in <worktree>
- 2026-12-04 03:24 assumption: Generator is scripts/gen-fields-doc.mjs, no package.json script added (human-only path); owner = normal setter of the field; worker_finished kept as a legacy event type
- 2026-12-04 03:25 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/106 (CodeQL); sent back for CI round 1 of 3, no review
- 2026-12-04 03:25 dispatcher started builder in <worktree>
- 2026-12-04 03:29 dispatcher started reviewer for 0703887
- 2026-12-04 03:31 review approved (round 1), waiting for your merge
- 2026-12-04 03:31 PR https://github.com/assisrafael/agentic-software-factory/pull/106 labeled approved
- 2026-12-04 03:31 PR https://github.com/assisrafael/agentic-software-factory/pull/106 (approved) merged into main on GitHub
- 2026-12-04 03:31 done: PR merged by the dispatcher
- 2026-12-04 03:31 removed worktree <worktree>

## Result

Fixed CodeQL alert (incomplete escaping) in scripts/gen-fields-doc.mjs: cell() now escapes backslashes as well as pipes. docs/FIELDS.md output unchanged; 458 tests pass; pushed.

PR: https://github.com/assisrafael/agentic-software-factory/pull/106

## Review

### Round 1 (2026-12-04 03:25) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/106). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CodeQL
  url: https://github.com/assisrafael/agentic-software-factory/runs/144793522153

### Round 1 (2026-12-04 03:31) - reviewer run 7371abf3

- **nit** `packages/sf/src/agents/run.ts:204` The `as EventType` cast on the template-string `${kind}_finished` bypasses the new type check. A typo in a kind would compile. A mapped lookup from kind to the *_finished event would keep it checked. Not blocking.

- **nit** `scripts/gen-fields-doc.mjs` No package.json script runs the generator (assumed in the log because package.json is human-only). The staleness test covers CI, and the file header and TAXONOMY.md give the command, so this is fine for now.

- **info** Checks run on the tip: pnpm lint, format:check, typecheck, test (458 pass), build:check, smoke all pass. `node scripts/gen-fields-doc.mjs --check` exits 0. The CodeQL fix (backslash escaping in cell()) is in and leaves FIELDS.md output unchanged. git status is clean.

**Verdict: approved** (0703887)
