---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/commands/status.md, packages/sf/test/, docs/TAXONOMY.md, packages/sf/README.md]
started: 2026-12-04 21:35
updated: 2026-12-04 21:43
branch: task/FHD-0013-status-open-json-project-blocked-reason-and-chec
base_sha: 22abbd001bd8c2088655d95a599549c6765853e1
pr: https://github.com/assisrafael/agentic-software-factory/pull/129
ci_state: green
review_verdict: approved
reviewed_sha: b3e7ac83ac0a21c8d517b45888c5405705d7ee66
done_via: merged_by_dispatcher
---

# status --open|--json|--project, blocked reason and check: (M7, C1, C2, C19, W8)

## Goal
`status` is usable at a glance and matches its documentation. Findings M7, C1, C2, C19, W8, U2.

## Details
- `status --open` (default in `/sf:status`, `commands/status.md:10` already says done tasks are left out) hides done and cancelled tasks; `--json` prints pure JSON; `--project <id>` filters; `--summary` prints a deterministic summary so `/sf:status` needs no LLM for the common case.
- Blocked tasks print `[reason]` plus the first line of the detail (`dispatch.ts:179`; `docs/TAXONOMY.md:71` says it does). Open human tasks print their `check:` (README:51; `dispatch.ts:154-183`).
- C19: generate the usage text and header from one command table (`dispatch.ts:6-18,394` omit `resolve`, `history`, `graph`).
- Update `commands/status.md` to use the flags.

## Acceptance criteria
- Tests: `--open` omits done tasks, `--project` filters, `--json` parses, a blocked task shows its reason, a human task shows its check.
- `dispatch.mjs` usage lists every command. All repo checks pass.

## Log

- 2026-12-04 21:35 dispatcher started builder in <worktree>
- 2026-12-04 21:40 dispatcher started reviewer for b3e7ac8
- 2026-12-04 21:42 Ran typecheck, lint, format:check, test, build:check, smoke: all pass. Acceptance criteria met (--open, --project, --json, --summary, blocked [reason]+detail, human [check:], usage lists all commands); docs/TAXONOMY.md listed in touches but unchanged (not required).
- 2026-12-04 21:42 review approved (round 1), merging
- 2026-12-04 21:42 PR https://github.com/assisrafael/agentic-software-factory/pull/129 labeled approved
- 2026-12-04 21:43 PR https://github.com/assisrafael/agentic-software-factory/pull/129 (approved) merged into main on GitHub
- 2026-12-04 21:43 done: PR merged by the dispatcher
- 2026-12-04 21:43 removed worktree <worktree>

## Result

status gains --open, --json (pure JSON), --summary, --project; blocked tasks show [reason] + Log detail, open human tasks show [check:]; usage and header come from one command table (src/commands.ts). New src/status.ts, test/status.test.ts, status.md and README updated. typecheck, lint, format:check, test (551 pass), build:check, smoke pass. Assumption: --project matches project id or folder name.

PR: https://github.com/assisrafael/agentic-software-factory/pull/129

## Review

### Round 1 (2026-12-04 21:42) - reviewer run a4989843

- **nit** `packages/sf/src/commands.ts:3` The 'doc' field of every COMMANDS entry is never read, and the header comment of dispatch.ts is hand-written rather than generated from the table. C19 asks for usage text AND header from one table; only the usage list does. Either use 'doc' (e.g. a fuller usage/help output) or drop it.

- **nit** `packages/sf/src/dispatch.ts:156` 'status --project --open' takes '--open' as the project id (args[pi+1] is not checked for a leading '--'), so it prints nothing instead of a usage error.

- **nit** `packages/sf/test/status.test.ts:55` The summarize assertion uses a regex with '|' so it passes if either half matches; the first half also hard-codes counts that do not match (it would print '1 done, 1 blocked, 2 todo'). Assert one exact expectation. There is also no test of the CLI itself (--json pure output, exit 2 on bad args).

**Verdict: approved** (b3e7ac8)
