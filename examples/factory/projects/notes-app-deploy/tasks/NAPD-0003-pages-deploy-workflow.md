---
status: blocked
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0001]
touches: [.github/workflows/deploy.yml]
started: 2026-12-02 09:27
updated: 2026-12-02 09:40
branch: task/NAPD-0003-pages-deploy-workflow
worktree: /root/workspace/.repos/.worktrees/NAPD-0003-pages-deploy-workflow
base_sha: e215ee1da12e638a866bca0796a42aedf549b772
---

# GitHub Actions workflow that gates and deploys to Pages

## Goal
Every push to `main` runs typecheck, lint and tests, builds for `/notes-app/`, and publishes the site to GitHub Pages; a failing gate blocks the deploy.

## Details
- Create `.github/workflows/deploy.yml`, triggered on `push` to `main` (a `workflow_dispatch` trigger is fine).
- A build job: checkout, set up Node (the repo has no pin; choose a version that satisfies the dependencies, such as an active LTS, and cache npm), `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, then `npm run build` with the base setting from NAPD-0001 set to `/notes-app/` for this step only, then `actions/configure-pages` and `actions/upload-pages-artifact` for `dist/`.
- A deploy job that `needs` the build job and uses `actions/deploy-pages` with the `github-pages` environment (output its page URL).
- Minimal permissions (`contents: read`, `pages: write`, `id-token: write` only where needed) and a `concurrency` group for Pages that does not cancel an in-progress deploy.
- Use the official actions at current major versions.
- The factory cannot change repository settings: until the human sets Settings, Pages, Source to GitHub Actions the deploy step fails on the first run, which is expected. Do not try to enable Pages from the workflow.

## Acceptance criteria
- The workflow file is valid YAML with the structure above (check with a YAML parser or `actionlint` if available).
- The deploy job cannot run unless typecheck, lint, tests and build succeeded.
- The base path is set only in the workflow's build step, not in `package.json` scripts or defaults.
- `npm run lint` and `npm run format:check` still pass with the new file.

## Log

- 2026-12-02 09:27 dispatcher started builder in /root/workspace/.repos/.worktrees/NAPD-0003-pages-deploy-workflow
- 2026-12-02 09:38 assumption: Node 22 LTS with npm cache; actions checkout@v4, setup-node@v4, configure-pages@v5, upload-pages-artifact@v3, deploy-pages@v4
- 2026-12-02 09:39 workflow committed on branch (checks pass: lint, format:check, typecheck, tests; YAML parses; actionlint unavailable)
- 2026-12-02 09:40 blocked: push rejected, the GitHub token lacks the `workflow` scope needed to create/update `.github/workflows/*`. Needs a token with `workflow` scope (or a human pushing the branch), then open the PR and set status review.
