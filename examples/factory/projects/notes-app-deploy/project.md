---
id: NAPD
status: active
priority: medium
repos: [/root/workspace/.repos/notes-app]
---

# notes-app-deploy

## Goal
The notes app is a pure SPA, so it is hosted on GitHub Pages and users can test it live from there. Done when the app is served at `https://assisrafael.github.io/notes-app/` and, from that URL, loads, creates and persists notes, and installs and works offline as a PWA. Every push to `main` that passes typecheck, lint and tests rebuilds and publishes the site through a GitHub Actions workflow, and a smoke check confirms the live page and its manifest load. The README links the live app and explains how deployment works.

## Non-goals
- No custom domain, DNS or CNAME; the site is the default project site under `/notes-app/`.
- No hosting other than GitHub Pages; no backend, analytics or error tracking.
- No pull request previews, staging site or per-branch deployments.
- No SPA 404 fallback: the app has no client-side router.
- No changes to the app's features or storage; only what the sub-path and the deployment require.
- The factory does not change repository settings: enabling Pages is a one-time step for the human (see Decisions).

## Milestones
1. **Sub-path build:** the app builds and runs correctly under `/notes-app/` in production while local dev, preview and tests keep working at `/`. The Vite `base`, the PWA manifest (`scope`, `start_url`, icon paths) and the service worker scope all follow one setting, so the installed PWA and offline mode work from the sub-path; verified with a production build served from that path. No dependencies on other milestones.
2. **Deploy workflow:** a GitHub Actions workflow in the app's repo that, on every push to `main`, installs dependencies, runs typecheck, lint and tests, builds, and publishes the artifact with the official Pages actions (`configure-pages`, `upload-pages-artifact`, `deploy-pages`) with the minimal permissions and a concurrency group. A failing gate blocks the deploy. Depends on 1.
3. **Smoke check:** after publishing, the workflow fetches the live URL and checks that the page, the web app manifest and the service worker load, and fails otherwise. Depends on 2.
4. **Docs:** the README links the live app, explains the sub-path and how the workflow deploys, and lists the one-time setup (Settings, Pages, Source: GitHub Actions). Depends on 2.

## Repos and stack
- One repo, `/root/workspace/.repos/notes-app` (`https://github.com/assisrafael/notes-app`), default branch `main`; every task targets it.
- Vite and `vite-plugin-pwa` as they are today; the base path comes from an environment variable or a build flag set only by the deploy workflow, so dev and tests are unaffected.
- GitHub Actions with the official Pages actions; Node version taken from the repo; the same npm scripts the repo already has (`typecheck`, `lint`, `test`, `build`).
- The smoke check is a short script or shell step in the workflow, with no new dependencies.

## Decisions
- **GitHub Actions deploy, not a `gh-pages` branch:** no build output is committed; the artifact goes straight to Pages.
- **Project site under `/notes-app/`:** `https://assisrafael.github.io/notes-app/`, so the base path is a build setting, not a custom domain.
- **Deploy on every push to `main`, behind the gates:** typecheck, lint and tests must pass first; the live app always matches `main`.
- **Live link in the README and a post-deploy smoke check** are in scope; PR previews and a 404 fallback are not.
- **Enabling Pages is a human step:** the factory cannot change repository settings. Until Settings, Pages, Source is set to GitHub Actions, the workflow's deploy step fails; that is expected on the first run.
- **Dev and tests keep base `/`:** only the production build for Pages uses the sub-path.

## Open questions

## History
- 2026-12-02 09:15 status: planning
- 2026-12-02 09:15 planner started
- 2026-12-02 09:16 planner wrote 5 task(s) (NAPD-0001-configurable-base-path .. NAPD-0005-readme-deployment-docs); project paused: inspect the tasks, then `project resume NAPD`
- 2026-12-02 09:17 status: active
