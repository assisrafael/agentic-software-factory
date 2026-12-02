---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: []
touches: [vite.config.ts]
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
