---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0012, NOTE-0025]
touches: [vite.config.ts]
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
