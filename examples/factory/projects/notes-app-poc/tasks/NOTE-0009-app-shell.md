---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0002, NOTE-0003]
touches: [src/App.svelte]
---

# App shell with layout slots

## Goal
App.svelte is a layout with named areas that later tasks fill with components.

## Details
Create the layout in src/App.svelte with named areas: toolbar, sidebar (folder tree and tag filter), note list and editor. Each area is a clearly marked placeholder, so that later milestones add their own component in its own file and mount it here with a one-line change. Plain CSS grid, minimal styling (a later task does the visual work).

## Acceptance criteria
- A component test renders App and finds the four areas.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
