---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/selfupdate.ts, packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/test/]
---

# A self-update that lands on broken code is noticed

## Goal
If the dispatcher restarts onto a dist/ that crashes at startup, the person is told instead of finding no dispatcher.

## Details
Review finding: `createUpdater` re-executes the dispatcher and exits; if the new code fails at import or startup nothing is running and nothing says why (the old process is gone, no rollback is possible for committed `dist/`).

- Before restarting, write `.dispatcher/restart.json` ({ from, to, at }). The new dispatcher removes it after its first successful pass.
- `status`, the sidebar and the watch view show "restart pending/failed" when the file is older than 2 minutes and no live dispatcher holds the lock, with the last 5 lines of `dispatcher.log`.
- The self-update never restarts again while `restart.json` is present and unconfirmed (no restart loop).

## Acceptance criteria
- Tests (injected deps) for: confirmed restart (file removed), failed restart (status reports it with the log tail), and no second restart while unconfirmed.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
