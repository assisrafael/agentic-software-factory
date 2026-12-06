---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/metrics.ts, packages/sf/build.mjs, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 18:18
updated: 2026-12-04 18:25
branch: task/FHD-0002-metrics-cli-is-its-own-entry-dispatch-json-outpu
base_sha: 6a2cdc49d99c920a2bd501a927667f9f1beea3f7
pr: https://github.com/assisrafael/agentic-software-factory/pull/117
ci_state: green
review_verdict: approved
reviewed_sha: 88f207ab220c863eb6cc8550f0b9b2f8b1a081bf
done_via: merged_by_dispatcher
---

# Metrics CLI is its own entry; dispatch --json outputs are pure JSON (E2)

## Goal
`node dist/dispatch.mjs <cmd>` prints no stray `no events for <cmd>` line and runs no metrics compute unless asked; `lint --json`, `doctor --json`, `trace --json` and `graph --json` output valid JSON. Finding E2.

## Details
Cause: `src/metrics.ts:362` guards its CLI with `process.argv[1] === fileURLToPath(import.meta.url)`. Bundled into `dist/dispatch.mjs` (via `pass.ts` -> `writeMetricsFile`) the test is true for every dispatch subcommand, and `compute()` reads all of `events.jsonl`. `budget.ts:2` already warns about it. Evidence: `status` prints `no events for status`; `lint --json | python -c json.load` fails; 44 `no events for run` lines in `dispatcher.log`.

Fix: move the CLI into its own entry (`metrics-cli.ts`, built as `dist/metrics.mjs`, update `build.mjs`) and keep `metrics.ts` a library. Keep `node dist/metrics.mjs [task] [--json]` working as documented. Add a test (and a smoke check in `test/smoke.mjs` if cheap, O3) that `dispatch.mjs lint --json`, `doctor --json`, `trace <task> --json` and `graph --json` stdout parses as JSON. `pnpm build` and commit `dist/`; run `pnpm run install-test`.

## Acceptance criteria
- `node packages/sf/dist/dispatch.mjs lint --json | node -e "JSON.parse(require('fs').readFileSync(0,'utf8'))"` exits 0 from the factory folder.
- `node dist/metrics.mjs` and `--json` still print the report.
- All repo checks pass, including `pnpm run install-test` and `pnpm smoke`.

## Log

- 2026-12-04 18:18 dispatcher started builder in <worktree>
- 2026-12-04 18:21 assumption: Smoke test traces the sample task GOV-0001-protected-paths for trace --json; I could not run dist/dispatch.mjs against the real factory folder here (command denied), so lint/doctor/graph/trace JSON is verified only through pnpm smoke.
- 2026-12-04 18:22 dispatcher started reviewer for 88f207a
- 2026-12-04 18:24 Checks pass on 88f207a: typecheck, lint, format:check, build:check (dist current), test (510/510), smoke (incl. the new lint/doctor/graph/trace --json checks), install-test. I could not run dist/metrics.mjs or dist/dispatch.mjs against the real factory folder (command denied), so those criteria rest on the smoke test and on reading the diff. The diff is correct: the main-module guard is gone from metrics.ts, metrics-cli.ts is the new dist/metrics.mjs entry, dispatch.mjs no longer contains compute or the CLI block, and the README is updated. No scope creep.
- 2026-12-04 18:24 review approved (round 1), waiting for your merge
- 2026-12-04 18:24 PR https://github.com/assisrafael/agentic-software-factory/pull/117 labeled approved
- 2026-12-04 18:25 PR https://github.com/assisrafael/agentic-software-factory/pull/117 (approved) merged into main on GitHub
- 2026-12-04 18:25 done: PR merged by the dispatcher
- 2026-12-04 18:25 removed worktree <worktree>

## Result

Moved the metrics CLI to src/metrics-cli.ts (built as dist/metrics.mjs via build.mjs); metrics.ts is now a library, so dispatch.mjs no longer runs compute or prints 'no events'. Smoke test checks lint/doctor/graph/trace --json parse as JSON. dist rebuilt and committed; README updated. Passed: format, typecheck, lint, test (510), build:check, smoke, install-test.

PR: https://github.com/assisrafael/agentic-software-factory/pull/117

## Review

### Round 1 (2026-12-04 18:24) - reviewer run 65aa833b

- **nit** `packages/sf/test/smoke.mjs:55` Smoke now guards the dispatch --json outputs, but nothing runs dist/metrics.mjs (plain and --json), the entry this change moved. A one-line smoke check that it exits 0 and that --json parses would keep it from breaking silently.

**Verdict: approved** (88f207a)
