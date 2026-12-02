---
status: done
pr: https://github.com/assisrafael/notes-app/pull/30
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0026, NOTE-0029]
touches: [README.md]
started: 2026-12-02 07:11
updated: 2026-12-02 07:22
branch: task/NOTE-0030-readme
worktree: /root/workspace/.repos/.worktrees/NOTE-0030-readme
base_sha: 725d1656dd430e8a72ee0220057611968cf3b045
review_verdict: approved
reviewed_sha: 1b9fb90c7b40a98aa05f6bb1fe519895f920e8e4
---

# README

## Goal
The README explains the app and how to run, test and install it.

## Details
Rewrite README.md: what the app is, features (markdown, folders, tags, search, backup, offline), stack, scripts (`dev`, `build`, `preview`, `test`, `lint`, `format`, `typecheck`), data storage and backup notes (data lives in the browser, export to keep it), and how to install it as a PWA and use it offline.

## Acceptance criteria
- README covers every item above and the commands in it exist in package.json.
- `npm run lint` and `npm run format:check` pass.

## Log

- 2026-12-02 07:11 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0030-readme
- 2026-12-02 07:20 assumption: backup buttons described as Export/Import; PWA steps kept generic across browsers
- 2026-12-02 07:20 PR opened: https://github.com/assisrafael/notes-app/pull/30; lint, format:check and tests pass
- 2026-12-02 07:16 dispatcher started reviewer for 1b9fb90
- 2026-12-02 07:21 review approved (round 1), waiting for your merge
- 2026-12-02 07:22 PR https://github.com/assisrafael/notes-app/pull/30 labeled approved and merged into main on GitHub
- 2026-12-02 07:22 done: PR merged by the dispatcher
- 2026-12-02 07:22 removed worktree /root/workspace/.repos/.worktrees/NOTE-0030-readme

## Review

### Round 1 (2026-12-02 07:16) - approved

- Checks: `npm run lint`, `npm run format:check`, `npm test` (149 passed), `npm run typecheck` (0 errors) all pass.
- Acceptance: README covers every required item; all 8 scripts exist in package.json; Export/Import labels and `notes-backup-<timestamp>.json` match the code. Only README.md changed (in scope).
- nit: README.md PWA section lists Safari as supporting the install icon / service worker flow; the steps are generic, so consider wording as "Chrome/Edge (desktop), Safari (Add to Home Screen)".
- nit: task Log timestamps are out of order (07:20 entries precede the 07:16 reviewer entry); not blocking.
