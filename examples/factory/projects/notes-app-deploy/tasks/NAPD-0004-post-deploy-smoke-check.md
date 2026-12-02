---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0003]
touches: [.github/workflows/deploy.yml, scripts/]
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
