---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0003]
touches: [.github/workflows/deploy.yml, scripts/]
started: 2026-12-02 10:13
updated: 2026-12-02 10:15
pr: https://github.com/assisrafael/notes-app/pull/34
branch: task/NAPD-0004-post-deploy-smoke-check
worktree: /root/workspace/.repos/.worktrees/NAPD-0004-post-deploy-smoke-check
base_sha: ee3bb268717fd3e4bba38f1d68013b9c889a3c8e
review_verdict: approved
reviewed_sha: 6181219a4fd358c5ca5f90027701b7393d18d60d
---

# Post-deploy smoke check of the live site

## Goal
After publishing, the workflow fetches the live URL and fails if the page, the web app manifest or the service worker do not load.

## Details
- Add a short script (for example `scripts/smoke-check.sh`, shell with `curl`, or a plain Node script) with no new dependencies, taking the site URL as an argument. It checks: the page returns 200 and contains the app mount point (`id="app"`); the manifest link in the page resolves, returns 200 and parses as JSON with `start_url` and `scope` equal to the site's path; the service worker file (`sw.js`) returns 200.
- Retry for a short, bounded time (Pages can take a moment to serve a fresh deploy) before failing; print what failed.
- Add a job or step in `.github/workflows/deploy.yml` that runs after `deploy-pages`, using the deployed page URL output, and fails the workflow on a bad check. It needs only `contents: read`.
- Keep the script free of repo-specific hard-coding beyond the URL it is given, and make sure lint and prettier do not break on it.

## Acceptance criteria
- Running the script against a local static server serving the `/notes-app/` build (see NAPD-0002) passes, and it exits non-zero when the manifest or `sw.js` is missing (shown in the Log).
- The workflow runs the check after the deploy job with the deployed URL.
- `npm run lint` and `npm run format:check` pass.

## Log

- 2026-12-02 10:13 dispatcher started builder in /root/workspace/.repos/.worktrees/NAPD-0004-post-deploy-smoke-check
- 2026-12-02 10:25 added scripts/smoke-check.mjs (Node, no deps) and a smoke-check job after deploy in deploy.yml; PR #34
- 2026-12-02 10:25 verified against a static server of the APP_BASE=/notes-app/ build: passes (exit 0); with manifest.webmanifest removed exit 1 (404 printed); with sw.js removed exit 1 (404 printed). lint, format:check and tests pass
- 2026-12-02 10:25 assumption: Node script rather than curl for JSON parsing; retry window 120s, configurable via SMOKE_TIMEOUT_SECONDS
- 2026-12-02 10:14 dispatcher started reviewer for 6181219

### Round 1 (2026-12-02 10:14) - approved

Checks (run in the worktree): `npm run lint` clean, `npm run format:check` "All matched files use Prettier code style!", `npm run typecheck` 0 errors 0 warnings, `npm test` 157 passed.
Functional check against a local static server of a `/notes-app/` layout: passes (exit 0) when all files exist; exits 1 with `sw.js returned HTTP 404` when sw.js is missing, and exit 1 with `manifest.webmanifest returned HTTP 404` when the manifest is missing. Acceptance criteria met; the diff touches only `scripts/smoke-check.mjs` and `.github/workflows/deploy.yml`.

- nit: `scripts/smoke-check.mjs:19`: `fetch` has no per-request timeout, so a hung connection could outlast the bounded retry window. Consider `signal: AbortSignal.timeout(10000)`.
- nit: `scripts/smoke-check.mjs:15`: `SMOKE_TIMEOUT_SECONDS`/`SMOKE_INTERVAL_SECONDS` are not validated; a non-numeric value gives NaN and the script fails on the first error without retrying.
- nit: `.github/workflows/deploy.yml`: the smoke-check job checks out the whole repo just to get one script; fine, but a sparse checkout of `scripts/` would be lighter.
- 2026-12-02 10:15 review approved (round 1), waiting for your merge
- 2026-12-02 10:15 PR https://github.com/assisrafael/notes-app/pull/34 labeled approved
- 2026-12-02 10:15 PR https://github.com/assisrafael/notes-app/pull/34 (approved) merged into main on GitHub
- 2026-12-02 10:15 done: PR merged by the dispatcher
- 2026-12-02 10:15 removed worktree /root/workspace/.repos/.worktrees/NAPD-0004-post-deploy-smoke-check
