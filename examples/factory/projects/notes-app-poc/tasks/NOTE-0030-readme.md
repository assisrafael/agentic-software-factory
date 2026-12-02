---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0026, NOTE-0029]
touches: [README.md]
---

# README

## Goal
The README explains the app and how to run, test and install it.

## Details
Rewrite README.md: what the app is, features (markdown, folders, tags, search, backup, offline), stack, scripts (`dev`, `build`, `preview`, `test`, `lint`, `format`, `typecheck`), data storage and backup notes (data lives in the browser, export to keep it), and how to install it as a PWA and use it offline.

## Acceptance criteria
- README covers every item above and the commands in it exist in package.json.
- `npm run lint` and `npm run format:check` pass.
