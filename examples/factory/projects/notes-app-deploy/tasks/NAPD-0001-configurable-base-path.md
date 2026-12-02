---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: []
touches: [vite.config.ts]
started: 2026-12-02 09:21
updated: 2026-12-02 09:27
pr: https://github.com/assisrafael/notes-app/pull/31
branch: task/NAPD-0001-configurable-base-path
worktree: /root/workspace/.repos/.worktrees/NAPD-0001-configurable-base-path
base_sha: bbe9fb897a0f0bec311ca1e4c8a54c69b099afab
review_verdict: approved
reviewed_sha: 6206f837cb59a70a5c8c24f69e6c0f683d689722
---

# Make the Vite base path and PWA manifest follow one setting

## Goal
A production build can be made for the sub-path `/notes-app/` by setting one environment variable; without it, everything stays at `/` exactly as today.

## Details
- Add a single setting read in `vite.config.ts` (an environment variable, e.g. `APP_BASE`, defaulting to `/`; normalize so it always starts and ends with `/`). Only the deploy workflow will set it (later task); dev, preview and tests must not need it.
- Vite `base`, the manifest `start_url` and `scope`, and the service worker scope must all derive from that one value. Icon paths in the manifest stay relative to the manifest or use the base, so they resolve under the sub-path.
- Check that nothing else in `index.html`, `src/main.ts` or the app hard-codes root-absolute asset URLs that would break under a sub-path (the `/src/main.ts` script tag is rewritten by Vite and is fine).
- No changes to app features or storage.

## Acceptance criteria
- `npm run build` (no variable) produces the same output shape as before: manifest `start_url` and `scope` are `/`, assets under `/assets/`.
- `APP_BASE=/notes-app/ npm run build` produces `index.html` referencing `/notes-app/assets/...`, a manifest with `start_url` and `scope` `/notes-app/`, and a service worker registered at `/notes-app/sw.js` with that scope.
- `npm run typecheck`, `npm run lint` and `npm test` pass.

## Log

- 2026-12-02 09:21 dispatcher started builder in /root/workspace/.repos/.worktrees/NAPD-0001-configurable-base-path
- 2026-12-02 09:24 assumption: empty/unset APP_BASE means `/`; icons stay relative; no root-absolute URLs elsewhere in index.html/src
- 2026-12-02 09:25 PR opened: https://github.com/assisrafael/notes-app/pull/31
- 2026-12-02 09:26 dispatcher started reviewer for 6206f83
- 2026-12-02 09:27 review approved (round 1), waiting for your merge
- 2026-12-02 09:27 PR https://github.com/assisrafael/notes-app/pull/31 labeled approved and merged into main on GitHub
- 2026-12-02 09:27 done: PR merged by the dispatcher
- 2026-12-02 09:27 removed worktree /root/workspace/.repos/.worktrees/NAPD-0001-configurable-base-path

## Result
vite.config.ts now reads APP_BASE (normalized, default `/`) and uses it for Vite base, manifest start_url/scope and PWA scope. Both builds verified; typecheck, lint and 149 tests pass.

### Round 1 (2026-12-02 09:26) - approved
- Acceptance criteria met. Built both variants and inspected the output: without `APP_BASE`, `index.html` references `/assets/...` and the manifest has `start_url` `/`; with `APP_BASE=/notes-app/`, `index.html` references `/notes-app/assets/...`, the manifest has `start_url` and `scope` `/notes-app/`, and the bundled registration calls `serviceWorker.register` with `sw.js` and `{scope:"/notes-app/"}`. Icon paths stay relative.
- Checks: typecheck (0 errors, 0 warnings), lint and `npm test` (23 files, 149 tests) all pass.
- Scope: only `vite.config.ts` changed. No root-absolute asset URLs in `index.html` or `src` apart from the `/src/main.ts` script tag, which Vite rewrites.
- nit: `vite.config.ts:7-10`: the normalization is hard to read (a template string plus a regex to collapse `//`). Something like `const trimmed = raw.replace(/^\/+|\/+$/g, ''); const base = trimmed ? `/${trimmed}/` : '/'` would be clearer.
- nit: no unit test covers the normalization (for example `notes-app`, `/notes-app`, an empty value). This is optional, since the config file is hard to test directly.
