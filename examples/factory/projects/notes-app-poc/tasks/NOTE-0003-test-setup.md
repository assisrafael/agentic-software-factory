---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0001]
touches: [package.json, package-lock.json, vite.config.ts]
---

# Set up Vitest, fake-indexeddb and component testing

## Goal
Unit and component tests can run in the repo, with IndexedDB available in tests.

## Details
Add Vitest with a jsdom environment, fake-indexeddb (auto-registered in a setup file so every test gets a fresh database), @testing-library/svelte and jest-dom matchers. Add scripts `test` (single run) and `test:watch`. Add one smoke test that renders the placeholder App and one that opens an IndexedDB database via fake-indexeddb. Vitest only: no browser/Playwright tests.

## Acceptance criteria
- `npm test` passes with both smoke tests.
- `npm run typecheck` and `npm run lint` pass.
