---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NAPD-0001]
touches: [src/pwa/]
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
