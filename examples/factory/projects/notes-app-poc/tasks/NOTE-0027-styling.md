---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0016, NOTE-0018, NOTE-0021, NOTE-0024]
touches: [src/App.svelte, src/app.css]
---

# Styling and responsive layout

## Goal
The app looks coherent and the layout works on narrow and wide screens.

## Details
Global styles (src/app.css) and component styles: consistent spacing, typography, colors, focus states, readable preview typography and code blocks, and a responsive layout (the sidebar collapses or stacks on narrow screens). No mobile-specific UI beyond responsive layout, no accessibility audit.

## Acceptance criteria
- Layout is usable at about 360px and at 1280px wide (describe the check in the Log).
- Existing tests, `npm run typecheck` and `npm run lint` pass.
