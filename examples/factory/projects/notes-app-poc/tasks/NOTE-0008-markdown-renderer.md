---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0003]
touches: [package.json, package-lock.json]
started: 2026-12-02 01:41
updated: 2026-12-02 01:52
branch: task/NOTE-0008-markdown-renderer
pr: https://github.com/assisrafael/notes-app/pull/5
worktree: /root/workspace/.worktrees/NOTE-0008-markdown-renderer
base_sha: 6fa6b92372725a77817b6a9f0bad911187e074d8
review_verdict: approved
reviewed_sha: 6867ed91694de9af8ea596d613758e2e2f1dba90
---

# Markdown rendering with sanitization

## Goal
A tested module turns markdown into safe HTML.

## Details
src/lib/markdown.ts exporting `renderMarkdown(src: string): string`: render with `marked`, then sanitize the output with `DOMPurify`, in that order. Raw HTML, script tags, inline event handlers and `javascript:` URLs must not survive. Normal markdown (headings, lists, code, links, tables) must still render.

## Acceptance criteria
- Unit tests cover normal markdown features and at least: `<script>`, `<img onerror=...>`, `<a href="javascript:...">` and raw `<iframe>` being neutralized.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 01:41 dispatcher started builder in /root/workspace/.worktrees/NOTE-0008-markdown-renderer
- 2026-12-02 01:44 assumption: marked and dompurify added as runtime deps; DOMPurify runs on the browser/jsdom window
- 2026-12-02 01:45 PR opened: https://github.com/assisrafael/notes-app/pull/5; test, typecheck, lint, format:check pass
- 2026-12-02 01:46 dispatcher started reviewer for d9ba073
- 2026-12-02 01:52 review approved (round 1), waiting for your merge
- 2026-12-02 01:52 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 01:52 PR https://github.com/assisrafael/notes-app/pull/5 labeled approved and merged into main on GitHub
- 2026-12-02 01:52 done: PR merged by the dispatcher
- 2026-12-02 01:52 removed worktree /root/workspace/.worktrees/NOTE-0008-markdown-renderer

## Result
src/lib/markdown.ts renderMarkdown (marked then DOMPurify) with 6 tests. PR: https://github.com/assisrafael/notes-app/pull/5

## Review

### Round 1 (2026-12-02 01:46) - approved
- Acceptance criteria met: `renderMarkdown` in src/lib/markdown.ts runs `marked` then `DOMPurify`, as specified. Tests cover headings, lists, code, links, tables, and the script, `img onerror`, `javascript:` and iframe cases.
- Checks: `npm test` passes (3 files, 9 tests), `npm run typecheck` reports 0 errors and 0 warnings, `npm run lint` is clean. `git status` is clean.
- Scope: only package.json, package-lock.json, and the new module and test file, matching the declared `touches`.
- nit: src/lib/markdown.test.ts:34 - the `javascript:` test only checks the string is absent. It does not check that the link text survives, so it would also pass if the whole link were dropped.
- nit: src/lib/markdown.ts:6 - `marked.parse(..., { async: false })` is fine. A short comment that DOMPurify needs a DOM (jsdom in tests) would help if this is ever used on the server.
