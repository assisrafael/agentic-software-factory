---
status: todo
repo: /root/workspace
depends_on: [SF-0046, SF-0043]
touches: [packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
---

# Sidebar: open a task or project in a details overlay

## Goal
Clicking a task row or a project row in the sidebar opens a details overlay that shows that task or project, with an X button (and Escape) to close it. It is an ordinary pane, not full screen.

## Details
Use the mod API's panes: a second pane next to the sidebar, `$.ui.open({ id: 'task-view', title: <the task or project name>, focus: true, closeOnEscape: true })`, in the pane's ordinary seat (no `placement: 'full'`: it docks beside the transcript or sits above the prompt, as the surface decides), asking for a generous size with `rows` and `columns`, drawn by a `ui.render` hook on `{ component: 'Pane', requestId: 'task-view' }`. The open must come from the person's press (a pane the person opened seats at any width), so open it from the row's `onPress`.
- **Rows:** make each task row of the task table, and each project row of the projects table, a `Button` that opens the overlay with its name. Keep the current layout, colors and hotkeys; add a visible hover or focus cue only if the surface offers one.
- **Content:** fetch `view.mjs task <name>` or `view.mjs project <id>` (SF-0046) when opening. Header: title, a one-line summary of the frontmatter (status, project, review verdict, branch, PR link), and the `✕` button at the top right. Body: the markdown drawn with the API's `Markdown` element (Goal, Details, Acceptance criteria, then Log, Result and Review). An error from the view is shown in the overlay.
- **Closing:** `✕` calls `$.ui.close({ id: 'task-view' })`; Escape closes it too (`closeOnEscape`). Closing returns to the sidebar with its state unchanged.
- **Long content:** if the API has no scrolling container for a pane, page it by lines with `j`/`k` (and the arrow, PageUp and PageDown keys) and show `line a-b of n` in the footer; if it does, use it.
- **Live:** while the overlay is open, re-read the item on the sidebar's poll so the status and log stay current; if it disappears, say so in the overlay instead of failing.
- **Fallback:** where panes are not available (no surface, or below the width the API seats a pane), the click does nothing visible and the sidebar keeps working; log it with `$.ui.log`.
- State for the open item goes in `$.state` with its type in `types/index.d.ts`, with a new `shape` tag, as the sidebar's other values.

## Acceptance criteria
- `claude plugin validate packages/sf` passes with no TypeScript errors, and a mod test (`claude plugin test packages/sf`, a `*.test.tsx` next to the hooks) covers: a click opening the overlay with the fetched content, the X closing it, an error from the view, a disappearing item.
- With the overlay closed, the sidebar looks and behaves exactly as before.
- The README's sidebar section mentions the overlay.
