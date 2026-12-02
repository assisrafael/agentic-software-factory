---
id: NOTE
status: done
priority: medium
repos: [/root/workspace/.repos/notes-app]
---

# notes-app-poc

## Goal
A markdown note-taking single-page app that runs entirely in the browser, built end to end by the factory as a proof of concept. Done when a user can, with no server: create, edit and delete notes written in markdown; see a live rendered preview; organize notes in a nested folder tree and with tags; find notes with ranked full-text search; and export all notes to a JSON file and import them back. Notes persist across reloads in IndexedDB. The app is an installable PWA that loads and works offline after the first visit. The repo has passing tests, lint and a README.

## Non-goals
- No backend, accounts, sync or sharing; no deployment or hosting setup.
- No mobile-specific UI beyond responsive layout, no push notifications or background sync.
- No rich-text (WYSIWYG) editing, attachments or images.
- No end-to-end browser tests (Playwright); no markdown export to .md files.
- No auth, encryption or production-grade accessibility audit.

## Milestones
1. **Scaffold:** Vite + Svelte + TypeScript project with lint, formatting, Vitest and fake-indexeddb set up and a placeholder page. No dependencies on other milestones.
2. **Storage layer:** typed IndexedDB repository for notes, folders (nested tree, one folder per note) and tags; unit-tested. Depends on 1.
3. **Markdown rendering:** marked + DOMPurify pipeline as a tested module; raw HTML and scripts cannot execute. Depends on 1.
4. **Notes UI:** list, create, edit, delete; editor with live preview. Depends on 2 and 3.
5. **Organization:** folder tree (create, rename, move, delete) and tags (add, remove, filter by tag). Depends on 4.
6. **Search:** MiniSearch index built from notes, kept in sync on every change, searchable from the UI with ranked results. Depends on 4 (and 5 for searching tags).
7. **Backup:** export all notes, folders and tags as one JSON file; import and restore from it with validation. Depends on 2.
8. **PWA:** web app manifest and icons, a service worker that precaches the app shell so it loads offline, installable in a browser; offline behavior verified. Depends on 1 (and 4 to see it work end to end).
9. **Polish and docs:** styling, empty and error states, component tests across the main flows, README (including how to install it). Depends on 4 to 8.

## Repos and stack
- One new repo, `/root/workspace/.repos/notes-app` (sibling of `todo-app`): everything lives there.
- Vite + Svelte + TypeScript; no backend.
- Storage: IndexedDB, with fake-indexeddb in tests.
- Markdown: `marked` to render, `DOMPurify` to sanitize the output.
- PWA: `vite-plugin-pwa` (Workbox) for the manifest and service worker.
- Search: MiniSearch (in-memory index built from IndexedDB).
- Tests: Vitest unit and component tests; lint and format as in the todo-app PoC (`npm run typecheck`, `npm test`, lint).

## Decisions
- **Single-page web app, not server-rendered:** you chose a client-side app with no backend.
- **IndexedDB for storage:** notes stay in the browser; because that data can be lost, a JSON export/import is in v1.
- **Svelte:** chosen over no-framework and React for less boilerplate.
- **Folders and tags both:** a note lives in exactly one folder (nested tree, or root); tags are independent and cross-cutting.
- **marked + DOMPurify:** render, then sanitize, so pasted HTML and scripts cannot run.
- **MiniSearch** over a plain filter: ranked, fuzzy full-text search.
- **PWA in v1:** added after the first interview, so the app can be installed and used offline; it fits because all data is already local. Only the app shell is cached by the service worker; notes stay in IndexedDB.
- **Serialize only where needed:** no up-front dependency install; each task adds the dependency it needs, and the planner declares `touches` so only tasks that really edit the same files wait for each other.
- **App shell with slots:** milestone 4 creates the layout (`App.svelte`) with named areas (sidebar tree, list, editor, toolbar). Milestones 5 to 7 each add a self-contained component in its own file and mount it in the shell with a one-line change.
- **Task granularity:** the planner aims for about 20 to 30 small tasks, each 15 to 90 minutes, so reviews stay small and more tasks can run in parallel.
- **Proof of concept quality bar, like todo-app:** works end to end with tests, lint and a README; no auth or deployment.
- **Vitest only:** unit and component tests, no real-browser tests.
- **New repo:** `/root/workspace/.repos/notes-app`, separate from `todo-app`.

## Open questions
- [x] The repo exists: `/root/workspace/.repos/notes-app`, cloned from https://github.com/assisrafael/notes-app with an initial commit on `main`.
- [x] Overlap on shared files: settled, see the Decisions on planning.

## History
- 2026-12-02 01:09 status: planning
- 2026-12-02 01:09 planner started
- 2026-12-02 01:10 planner wrote 30 task(s) (NOTE-0001-scaffold .. NOTE-0030-readme); project paused: inspect the tasks, then `project resume NOTE`
- 2026-12-02 01:11 status: active
- 2026-12-02 09:03 status: done
