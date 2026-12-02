---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0003]
touches: [package.json, package-lock.json]
---

# Markdown rendering with sanitization

## Goal
A tested module turns markdown into safe HTML.

## Details
src/lib/markdown.ts exporting `renderMarkdown(src: string): string`: render with `marked`, then sanitize the output with `DOMPurify`, in that order. Raw HTML, script tags, inline event handlers and `javascript:` URLs must not survive. Normal markdown (headings, lists, code, links, tables) must still render.

## Acceptance criteria
- Unit tests cover normal markdown features and at least: `<script>`, `<img onerror=...>`, `<a href="javascript:...">` and raw `<iframe>` being neutralized.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
