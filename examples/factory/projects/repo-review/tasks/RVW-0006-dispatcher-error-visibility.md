---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/test/]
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
