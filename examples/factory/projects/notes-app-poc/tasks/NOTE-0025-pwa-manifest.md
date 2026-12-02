---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0001]
touches: [package.json, package-lock.json, vite.config.ts, index.html]
---

# PWA manifest and icons

## Goal
The app has a web app manifest and icons so a browser can offer to install it.

## Details
Add `vite-plugin-pwa` with a manifest (name, short name, theme and background colors, display standalone, start URL) and icons (192, 512 and a maskable one) under public/. Icons may be simple generated images. Only the app shell is handled; notes stay in IndexedDB.

## Acceptance criteria
- `npm run build` emits manifest.webmanifest referencing existing icon files and index.html links it.
- `npm run typecheck` and `npm run lint` pass.
