---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0003, NAPD-0004]
touches: [README.md]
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
