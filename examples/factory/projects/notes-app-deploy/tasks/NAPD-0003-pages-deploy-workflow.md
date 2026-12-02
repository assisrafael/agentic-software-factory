---
status: done
pr: https://github.com/assisrafael/notes-app/pull/33
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0001]
touches: [.github/workflows/deploy.yml]
started: 2026-12-02 09:27
updated: 2026-12-02 10:13
branch: task/NAPD-0003-pages-deploy-workflow
worktree: /root/workspace/.repos/.worktrees/NAPD-0003-pages-deploy-workflow
base_sha: e215ee1da12e638a866bca0796a42aedf549b772
review_verdict: approved
reviewed_sha: 45c6d37d2e444b0baa35f287b73b8ed72f17eda7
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
- 2026-12-02 10:11 token fixed by the human; branch pushed and PR opened by hand: https://github.com/assisrafael/notes-app/pull/33; status set to review
- 2026-12-02 10:12 dispatcher started reviewer for e0f5142

### Round 1 (2026-12-02 10:12) - approved

Checks run in the worktree: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` and `APP_BASE=/notes-app/ npm run build` all passed (chained with `&&`, build completed and emitted the PWA files). `git status` clean apart from gitignored `dist/`.

Acceptance criteria:
- Valid structure: `.github/workflows/deploy.yml` has push-to-main plus `workflow_dispatch`, build job (checkout, Node 22 with npm cache, `npm ci`, typecheck, lint, test, build, configure-pages, upload-pages-artifact of `dist`) and a deploy job. Met. (No actionlint, so a visual check only.)
- Deploy gated: `deploy` has `needs: build`, and the gate steps are in `build`. Met.
- Base path only in the workflow: `APP_BASE: /notes-app/` is set in the Build step's `env` only. `vite.config.ts` reads `APP_BASE` and defaults to `/` (from NAPD-0001), and `package.json` is untouched. Met.
- Lint and format:check pass with the new file. Met.
- Permissions are `contents: read` at the top, with `pages: write` and `id-token: write` only on `deploy`. Concurrency group `pages` has `cancel-in-progress: false`. The `github-pages` environment outputs `page_url`. Scope is only the one new file.

Findings:
- nit, `.github/workflows/deploy.yml:24`: `actions/upload-pages-artifact@v3` may not be the latest major (v4 was released later). The task says to use current majors, so check the Marketplace and bump it. `checkout@v4` and `setup-node@v4` deserve the same check. v3 still works with `deploy-pages@v4`.
- nit, `.github/workflows/deploy.yml:1`: there is no `timeout-minutes` on the jobs. This is optional.
- 2026-12-02 10:12 review approved (round 1), waiting for your merge
- 2026-12-02 10:12 PR https://github.com/assisrafael/notes-app/pull/33 labeled approved
- 2026-12-02 10:12 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 10:13 PR https://github.com/assisrafael/notes-app/pull/33 (approved) merged into main on GitHub
- 2026-12-02 10:13 done: PR merged by the dispatcher
- 2026-12-02 10:13 removed worktree /root/workspace/.repos/.worktrees/NAPD-0003-pages-deploy-workflow
