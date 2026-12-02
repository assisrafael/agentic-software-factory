---
status: done
pr: https://github.com/assisrafael/notes-app/pull/32
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0001]
touches: [src/pwa/]
started: 2026-12-02 09:27
updated: 2026-12-02 09:30
branch: task/NAPD-0002-base-path-tests
worktree: /root/workspace/.repos/.worktrees/NAPD-0002-base-path-tests
base_sha: e215ee1da12e638a866bca0796a42aedf549b772
review_verdict: approved
reviewed_sha: 8a3d143851cf72d809ad9ad98cb832be105fcd6c
---

# Test and verify the sub-path production build

## Goal
Automated tests and a verified manual run prove the production build works from `/notes-app/`, and that the default build still works at `/`.

## Details
- Add a test in `src/pwa/`, in the style of the existing `service-worker.test.ts` (builds with Vite into a temp dir), that builds with the base setting from the previous task set to `/notes-app/` and asserts: built `index.html` asset URLs and the service worker registration use `/notes-app/`; the generated web app manifest has `start_url` and `scope` `/notes-app/` and icon entries that resolve under it; the precache list still covers the shell and icons. Restore the environment variable afterwards so other tests are unaffected.
- Assert the default build still yields `/` for `start_url` and `scope`.
- Manually verify (and note it in the Log): serve the sub-path build so that it is reachable at `/notes-app/` (for example `npm run preview` with the same base, or a static server over a directory containing `notes-app/`), then confirm the page loads, notes can be created and persist across reload, and the service worker registers with scope `/notes-app/`.

## Acceptance criteria
- New tests pass and fail if the base path, `start_url` or `scope` regress.
- `npm run typecheck`, `npm run lint` and `npm test` pass.
- The Log records the manual sub-path check and its outcome.

## Log

- 2026-12-02 09:27 dispatcher started builder in /root/workspace/.repos/.worktrees/NAPD-0002-base-path-tests
- 2026-12-02 09:35 added src/pwa/base-path.test.ts (sub-path and default builds); typecheck, lint, npm test (157 tests) pass; mutation check (start_url -> "/") makes the new test fail
- 2026-12-02 09:38 manual check: built with APP_BASE=/notes-app/ into a notes-app/ dir and ran `vite preview` with the same base: /notes-app/, sw.js, manifest and all asset URLs return 200 under /notes-app/, / redirects to /notes-app/. No browser exists in this environment, so SW registration, note creation and reload persistence were NOT exercised in a real browser; the built bundle was asserted to register /notes-app/sw.js with scope /notes-app/ and App tests cover persistence in jsdom
- 2026-12-02 09:40 PR opened: https://github.com/assisrafael/notes-app/pull/32
- 2026-12-02 09:29 dispatcher started reviewer for 8a3d143
- 2026-12-02 09:30 review approved (round 1), waiting for your merge
- 2026-12-02 09:30 PR https://github.com/assisrafael/notes-app/pull/32 labeled approved and merged into main on GitHub
- 2026-12-02 09:30 done: PR merged by the dispatcher
- 2026-12-02 09:31 removed worktree /root/workspace/.repos/.worktrees/NAPD-0002-base-path-tests

## Result

PR https://github.com/assisrafael/notes-app/pull/32 adds `src/pwa/base-path.test.ts` covering the `/notes-app/` and default `/` production builds. Checks pass. Caveat: the in-browser manual check (SW registration, persistence on reload) could not be run, as no browser is available here.

### Round 1 (2026-12-02 09:29) - approved

Checks on tip 8a3d143: `npm run typecheck` (0 errors, 0 warnings), `npm run lint` (clean) and `npm test` (24 files, 157 tests passed) all pass. The diff is one new file, `src/pwa/base-path.test.ts`, which is within the task's scope (`src/pwa/`). It covers the sub-path index.html URLs, the SW registration url and scope, the manifest `start_url`/`scope`, icons under the base, the precache list, and the default `/` build. APP_BASE is restored in `finally`.

- nit: `src/pwa/base-path.test.ts:56` - the "restores APP_BASE after building" test runs after `beforeAll` and compares against a value captured at describe time. It can't fail if the restore were skipped by a different test file, and it is only mildly useful. Consider asserting it inside `buildWithBase`'s callers or dropping it.
- nit: `src/pwa/base-path.test.ts:74-75` - the SW registration assertions depend on minified output (`scope:\`/notes-app/\``). A Vite or minifier change in formatting would break them without a real regression. Acceptable, but brittle.
- nit: the manual-check criterion is only partly met. The Log honestly records that no browser was available, so SW registration, note creation and reload persistence were not checked in a real browser. The preview-server checks and the jsdom App tests are a reasonable substitute. A human may want to do the browser run before release.
