---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0003, NAPD-0004]
touches: [README.md]
started: 2026-12-02 10:15
updated: 2026-12-02 10:17
pr: https://github.com/assisrafael/notes-app/pull/35
branch: task/NAPD-0005-readme-deployment-docs
worktree: /root/workspace/.repos/.worktrees/NAPD-0005-readme-deployment-docs
base_sha: f5a1278a4687bb59e91bf3e53694b260e1f926f6
review_verdict: approved
reviewed_sha: 909a6e9997065e0f6fb1bec82d17fb5324515aea
---

# README: live app link and deployment guide

## Goal
The README links the live app and explains how deployment works, including the one-time Pages setup.

## Details
- Near the top, link the live app: `https://assisrafael.github.io/notes-app/`.
- Add a "Deployment" section covering: the app is served under the sub-path `/notes-app/` and how the base path setting from NAPD-0001 is used (set only by the workflow; dev, preview and tests stay at `/`, and how to build locally for the sub-path); that every push to `main` runs typecheck, lint and tests, then builds and publishes with GitHub Actions, and a failing gate blocks the deploy; that a smoke check verifies the live page, manifest and service worker after publishing.
- List the one-time setup: repository Settings, Pages, Source: GitHub Actions; and note that the first workflow run fails at the deploy step until that is done.
- Adjust the existing PWA install section if it contradicts the live URL; keep other content as is. Do not document anything the workflow does not do (no custom domain, previews or staging).

## Acceptance criteria
- README contains the live URL, the deployment explanation and the one-time setup steps, matching the actual workflow and script file names.
- `npm run format:check` passes.

## Log

- 2026-12-02 10:15 dispatcher started builder in /root/workspace/.repos/.worktrees/NAPD-0005-readme-deployment-docs
- 2026-12-02 10:30 assumption: local sub-path preview uses default port 4173; mentioned manual workflow_dispatch trigger
- 2026-12-02 10:30 typecheck, lint, tests and format:check pass; PR opened: https://github.com/assisrafael/notes-app/pull/35
- 2026-12-02 10:16 dispatcher started reviewer for 909a6e9
- 2026-12-02 10:17 review approved (round 1), waiting for your merge
- 2026-12-02 10:17 PR https://github.com/assisrafael/notes-app/pull/35 labeled approved
- 2026-12-02 10:17 PR https://github.com/assisrafael/notes-app/pull/35 (approved) merged into main on GitHub
- 2026-12-02 10:17 done: PR merged by the dispatcher
- 2026-12-02 10:17 removed worktree /root/workspace/.repos/.worktrees/NAPD-0005-readme-deployment-docs

## Review

### Round 1 (2026-12-02 10:16) - approved

- Checked `README.md` against `.github/workflows/deploy.yml`, `scripts/smoke-check.mjs` and `vite.config.ts`: live URL, `APP_BASE` explanation, local sub-path build, the three jobs, the gate blocking deploy, and the one-time Pages setup all match. Nothing undocumented is claimed.
- `npm run format:check`: "All matched files use Prettier code style!". Only `README.md` changed; `git status` is clean.
- nit: README.md (Deployment, local build): `npm run preview` is documented on port 4173 (Vite default), which is fine, but it would hold up better with a note that the port may differ if it is taken.
- nit: The `## Log` line says "typecheck, lint, tests ... pass", but the diff is README-only, so that check was redundant. No action needed.
