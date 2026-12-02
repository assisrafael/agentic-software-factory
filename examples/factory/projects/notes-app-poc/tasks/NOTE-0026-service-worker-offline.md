---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0012, NOTE-0025]
touches: [vite.config.ts]
started: 2026-12-02 05:33
updated: 2026-12-02 05:44
pr: https://github.com/assisrafael/notes-app/pull/20
branch: task/NOTE-0026-service-worker-offline
worktree: /root/workspace/.repos/.worktrees/NOTE-0026-service-worker-offline
base_sha: 591cd578354d9782ae5ea56a4f53e3c80a047fea
review_verdict: approved
reviewed_sha: a7d9bdf0b6b941c00d8a360ab8412b318d0ffa16
---

# Service worker precache and offline check

## Goal
The service worker precaches the app shell so the app loads offline after the first visit.

## Details
Configure vite-plugin-pwa (Workbox) to register the service worker and precache the built shell (html, js, css, icons); do not cache notes data. Add a unit test or a build-output check that the generated service worker's precache manifest includes index.html and the main bundles. Document in the Log a manual offline verification via `npm run build && npm run preview` and the browser's offline mode; if a headless check is not possible say so. No Playwright.

## Acceptance criteria
- `npm run build` produces a service worker whose precache list contains index.html and the JS/CSS assets (checked by a test or script).
- The service worker is registered from src/main.ts.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 05:33 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0026-service-worker-offline
- 2026-12-02 05:38 assumption: vite.config.ts already had the Workbox precache config (html/js/css/png/webmanifest, no runtime caching), so only registration (src/main.ts via virtual:pwa-register) and a test were added
- 2026-12-02 05:39 npm test (101), typecheck, lint, prettier all pass; test builds to a temp dir and checks sw.js precache has index.html, all assets/*.js|css and icons
- 2026-12-02 05:39 manual offline check (not run, no headless browser): `npm run build && npm run preview`, open the preview URL, reload once so the SW installs, then DevTools > Network > Offline (or Application > Service Workers > Offline) and reload; the app should still load
- 2026-12-02 05:40 PR opened: https://github.com/assisrafael/notes-app/pull/20
- 2026-12-02 05:39 dispatcher started reviewer for 64f7929
- 2026-12-02 05:44 review approved (round 1), waiting for your merge
- 2026-12-02 05:44 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 05:44 PR https://github.com/assisrafael/notes-app/pull/20 labeled approved and merged into main on GitHub
- 2026-12-02 05:44 done: PR merged by the dispatcher
- 2026-12-02 05:44 removed worktree /root/workspace/.repos/.worktrees/NOTE-0026-service-worker-offline

## Result
PR #20: registers the service worker in src/main.ts and adds a build-output test of the precache manifest.

### Round 1 (2026-12-02 05:39) - approved

Checks run in the worktree: `npm test` (14 files, 101 tests passed, including the new build-output test), `npm run typecheck` (0 errors, 0 warnings), `npm run lint` (clean), `npm run format:check` (clean). `git status` clean afterwards.

Acceptance criteria: all met. The test builds to a temp dir and checks that sw.js precaches index.html, every assets/*.js|css file and the icons. `registerSW` is called from src/main.ts. Manual offline steps are in the Log, with the headless limitation stated. No Playwright. The Workbox precache config already existed in vite.config.ts, and the diff touches only main.ts, the new test and a tsconfig types entry, so there is no scope creep.

Findings:
- nit: src/pwa/service-worker.test.ts:36. The "no runtime caching" regex (`registerRoute(` not followed by `new X.NavigationRoute`) is brittle against minified output. It would pass vacuously if the minifier changed the shape. Consider also asserting that the precache list has no URL pointing at data or API paths.
- nit: Task Log timestamps are out of order (PR opened 05:40 before the reviewer start at 05:39). Cosmetic only.
