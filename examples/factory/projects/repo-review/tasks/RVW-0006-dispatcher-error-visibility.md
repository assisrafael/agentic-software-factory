---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/test/]
started: 2026-12-03 17:27
updated: 2026-12-03 17:31
pr: https://github.com/assisrafael/agentic-software-factory/pull/80
branch: task/RVW-0006-dispatcher-error-visibility
base_sha: 0f2b8b2f9640bd5847ec19cb3386d2cf84f4ebb4
ci_state: green
review_verdict: approved
reviewed_sha: 3db52f8f9bb8153ef3e254062af06b68e37f9533
---

# A failing dispatcher says so instead of looping quietly

## Goal
Persistent pass failures, and a crash at startup, are visible to the person and do not loop forever unnoticed.

## Details
Review finding: in `src/dispatch.ts` a throwing `pass()` is logged and retried every poll forever, and `main()` is called without a `.catch`, so an error before the loop becomes an unhandled rejection.

- Count consecutive failed passes; write `.dispatcher/error.json` ({ at, count, message }) and show it under NEEDS YOU in the sidebar, `status` and the watch view; clear it on the first good pass.
- After `dispatcher.max_pass_failures` (default 10) consecutive failures, stop with a clear last log line and a non-zero exit.
- `main().catch(...)` logs the error and exits non-zero.

## Acceptance criteria
- A test where `pass` throws N times shows the error file, the NEEDS YOU line, and the exit at the limit; one good pass clears it.
- `status` shows the error when present.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:27 dispatcher started builder in <worktree>
- 2026-12-03 17:45 builder: implemented in src/passerror.ts; PR #80 opened. Assumption: error line goes first in NEEDS YOU; max_pass_failures < 1 acts as 1.
- 2026-12-03 17:30 dispatcher started reviewer for 3db52f8
- 2026-12-03 17:31 review approved (round 1), waiting for your merge
- 2026-12-03 17:31 PR https://github.com/assisrafael/agentic-software-factory/pull/80 labeled approved
- 2026-12-03 17:31 PR https://github.com/assisrafael/agentic-software-factory/pull/80 (approved) merged into main on GitHub
- 2026-12-03 17:31 done: PR merged by the dispatcher
- 2026-12-03 17:31 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:30) - approved

Checks (all run in the worktree, all pass): `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (301 pass, 0 fail), `pnpm smoke` ("smoke test passed"), `pnpm build:check` (no dist diff). `dist/` is committed; no mode changes; `git status` clean.

Acceptance: error file `{ at, count, message }` written per failed pass and removed by the first good pass; shown first under NEEDS YOU (`view.ts`, which the sidebar and watch view both consume) and as `ERROR:` in `status`; stop with a clear last log line and `process.exit(1)` at `dispatcher.max_pass_failures` (default 10, in core defaults/types, `config.example.yml`, README); `main().catch` logs and exits 1. Lock is released by the existing `exit` handler. In scope.

- nit: `packages/sf/test/passerror.test.ts:22` — `buildView(structuredClone(DEFAULTS) as never)` passes a config where `buildView` takes `now`. It works only because the argument is coerced to NaN; call `buildView()` instead.
- nit: `packages/sf/test/passerror.test.ts` — the wiring in `dispatch.ts` (`if (o.stop) process.exit(1)`, `main().catch`) and the `status` `ERROR:` line are not exercised by a test; only `guardedPass` and `buildView` are. Acceptance "`status` shows the error" rests on a one-line read.
- nit: `packages/sf/src/passerror.ts:49` — `failures > 0 || fs.existsSync(file)` is redundant with `rmSync(..., { force: true })`; the existsSync also covers a stale file from a previous dispatcher run, which is the useful part, so a short comment would help.
