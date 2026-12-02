---
status: done
pr: https://github.com/assisrafael/notes-app/pull/29
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0026, NOTE-0028]
touches: [src/App.test.ts, src/App.svelte, src/test/, src/test/flows.test.ts, src/App.flows.test.ts, src/lib/components/, src/lib/stores/, package.json, vite.config.ts]
scouted: true
updated: 2026-12-02 07:11
started: 2026-12-02 07:01
branch: task/NOTE-0029-component-tests
worktree: /root/workspace/.repos/.worktrees/NOTE-0029-component-tests
base_sha: b9b453907575c8ed8aa9712f54e8d10570a1f12e
review_verdict: approved
reviewed_sha: 43c4eedd1e5eec5c279b45623b53aea9979c573b
---

# Component tests across the main flows

## Goal
The main user flows are covered end to end at the component level, in Vitest.

## Details
Add integration-style component tests that render the whole App with fake-indexeddb: create, edit with preview, delete; folder create, move note; tag add and filter; search; export then import. Fill gaps only; do not duplicate existing tests. No Playwright or real-browser tests.

## Acceptance criteria
- `npm test` passes with the new flow tests.
- `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 07:01 dispatcher started a scout to guess which files this task touches
- 2026-12-02 07:01 scout guessed touches: src/App.test.ts, src/App.svelte, src/test/, src/test/flows.test.ts, src/App.flows.test.ts, src/lib/components/, src/lib/stores/, package.json, vite.config.ts
- 2026-12-02 07:01 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0029-component-tests
- 2026-12-02 07:09 assumption: only App-level flows added in src/App.flows.test.ts; per-component tests left as is
- 2026-12-02 07:09 assumption: import is a merge by id, so the export/import test deletes the note before importing
- 2026-12-02 07:10 PR opened: https://github.com/assisrafael/notes-app/pull/29; npm test, typecheck, lint pass
- 2026-12-02 07:06 dispatcher started reviewer for 43c4eed
- 2026-12-02 07:11 review approved (round 1), waiting for your merge
- 2026-12-02 07:11 PR https://github.com/assisrafael/notes-app/pull/29 labeled approved and merged into main on GitHub
- 2026-12-02 07:11 done: PR merged by the dispatcher
- 2026-12-02 07:11 removed worktree /root/workspace/.repos/.worktrees/NOTE-0029-component-tests

## Result
Added src/App.flows.test.ts (6 flow tests on the whole App with fake-indexeddb). PR: https://github.com/assisrafael/notes-app/pull/29

### Round 1 (2026-12-02 07:06) - approved

Checks (run in the worktree): `npm test` 23 files / 149 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean; prettier clean on the new file. Only `src/App.flows.test.ts` was added, so scope is fine. All required flows are covered: create/edit/preview/delete, folder create and move, tag add and filter, search, export then import.

- nit: `src/App.flows.test.ts:136-137` assigns `URL.createObjectURL` and `URL.revokeObjectURL` directly, so `vi.restoreAllMocks()` does not restore them and they leak to later tests in the file. Use `vi.stubGlobal` or save and restore the originals.
- nit: `src/App.flows.test.ts:79` (the "keeps the note when delete is not confirmed" test) is an extra case beyond the task's list. It is harmless.
