# Page specs for the factory control app

Every screen of the app has a written page spec before anyone builds it. The people
and agents who build the screens cannot always see a window, so the spec is what
they build from. The person who checks the app by hand on a Mac compares the window
against the same spec. A spec is plain text: anyone can read it without knowing the code.

## The format

Each page spec has these sections, in this order.

1. **Purpose.** One or two sentences: what the page is for and who opens it, and why.
2. **What is shown.** Every piece of information on the page, named in words a user
   would use (for example "task title", "status tag"). Say where the data comes from
   only if it is not obvious. No new data: pages show what the factory folder holds.
3. **Layout.** The regions of the page and their order, from top to bottom and left to
   right (for example "header, then filter row, then columns side by side"). Say which
   regions scroll, which stay fixed and how the page behaves when the window is narrow.
4. **States.** What the page looks like in each case:
   - *Loading:* what shows while data is read (a placeholder skeleton, never a blank page).
   - *Empty:* what shows when there is nothing to list, with a short sentence and, if
     it helps, the next step.
   - *Error:* what shows when data cannot be read, with the reason in plain words.
   - *Normal:* the page with data, including the long or unusual cases (very long
     titles, many items).
5. **Interactions.** Every click, key press, toggle or field change, and what happens
   next (which page opens, what changes, what is confirmed first).
6. **Shared widgets and status colors.** The shared widgets the page uses (task card,
   status tag, project tag, section panel, empty state, skeleton, and the library
   components behind them) and which status colors appear. A page never picks its own
   colors: it uses the status colors defined once for light and dark.
7. **Checked by hand.** A numbered list of things the person on the Mac looks at, each
   one a yes or no answer ("the board scrolls sideways when columns do not fit").

A spec has no code terms. When a section does not apply, write "none" rather than
leaving it out, so a reader knows it was considered.

## Design choices already decided

These apply to every page. A spec does not repeat them but must not contradict them.

- **Look.** Dark first: the app opens dark unless the system says light, and it
  follows the macOS light or dark setting. There is no theme picker.
- **One theme, one set of widgets.** Every page uses the same theme and the same
  shared widgets. Nothing is hand-drawn when the component library has it (the graph
  keeps its own drawing but takes its colors from the status colors).
- **Status colors.** One color per status (todo, doing, review, blocked, done,
  cancelled) plus a marker for human tasks, defined once for both modes.
- **Type and spacing scale.** Names later specs cite. Text: page title (24), section
  title (16), body (14), small (12), monospace (13). Spacing: small (4), medium (8),
  large (16), page padding (24). Pages use only these.
- **Sidebar.** It lists pages only, each with an icon: Dashboard, Board, Graph, Log,
  Control, Chat. A task page or a project page opens from a card or a link, never from
  the sidebar. One "+ New" button replaces "New task" and "New project" and offers both.
- **Task card.** Shows the task ID, the title, a status tag, a project tag, "waits on N"
  (how many tasks it depends on that are not done; hidden when 0) and a marker when
  the task is for a human. Repo, pull request, cost and review rounds stay on the
  task page.
- **Board columns.** Each column scrolls up and down; the board scrolls sideways when
  the columns do not fit. `done` and `cancelled` are collapsed: they show a count and
  the latest 20 cards, with a control to show all. The other columns show everything.
- **Connection state.** A small tag in a status bar at the bottom of the window. Its
  tooltip explains the state. The long "run `pair`" explanation sits in a collapsible
  alert on the Control page. There is no top banner and no connection text in the sidebar.

## Widget: the task card

One task as a small card. It looks and behaves the same on every page.

- **Top line.** The task ID in small muted text on the left. On the right, the human
  marker when the task is for a human.
- **Title.** In body text, at most two lines; a longer title is cut with an ellipsis and
  never makes the card wider.
- **Bottom line.** The status tag and the project tag on the left (a task with no project
  shows "ad hoc"). On the right "waits on N", only when N is above zero.
- **Not on the card.** Repo, pull request, cost and review rounds; they stay on the task page.
- **States.** Normal; hover (a raised look and a pointer); waiting (N above zero);
  human. A status the app does not know still renders, with the neutral color.
- **Interaction.** A click opens the task page.
- **Checked by hand.** 1. A card with dependencies shows "waits on N" and one without
  shows nothing there. 2. A human task shows the human marker at the top right.
  3. A three-line title shows two lines and an ellipsis. 4. Hovering raises the card and
  shows a pointer. 5. Clicking opens the task page.

## Pages and forms that need a spec

Six pages, one per sidebar entry:

1. Dashboard
2. Board (the example below)
3. Graph
4. Log
5. Control
6. Chat

Pages opened from a card or link, not from the sidebar:

7. Task page
8. Project page

Forms and dialogs:

9. New task form
10. New project form
11. Confirmation dialogs (for actions that change or stop something)

Also needed once, for the shell around all pages: the window shell (sidebar, "+ New"
button, status bar). Milestone 2 specs the shell and the Board; milestone 3 the
Dashboard, task and project pages and the forms; milestone 4 the Graph, Log, Control
and Chat pages.

## Example: the Board

### Purpose
The Board shows every task of the factory in columns by status, so a person sees at a
glance what is waiting, running, in review, blocked or finished, and opens a task from it.

### What is shown
- One column per status, in this order: todo, doing, review, blocked, done, cancelled.
  Each column has a title and the number of tasks in it.
- In each column, one task card per task (see the card in the design choices: ID,
  title, status tag, project tag, "waits on N", human marker).
- A filter row above the columns: a text box to search by ID or title, and a project
  choice to show one project's tasks.

### Layout
- Top: the filter row, fixed, never clipped: when the window is narrow its controls
  wrap to a second line instead of being cut off.
- Below it: the columns side by side, equal width, in the order above.
- Each column scrolls up and down by itself; the column title stays visible.
- When the columns do not fit the window width, the whole board scrolls sideways; the
  filter row stays in place.
- The `done` and `cancelled` columns are collapsed: they show the count, the latest 20
  cards and a "Show all (N)" control under them (only when N is more than 20).

### States
- *Loading:* each column shows a few skeleton cards; the filter row is visible but disabled.
- *Empty:* with no tasks at all, the board shows an empty state in place of the
  columns: "No tasks yet" and a hint to use "+ New". When a filter hides every task,
  the columns stay and each shows "No matching tasks".
- *Error:* if the factory folder cannot be read, an alert replaces the columns with
  the reason in plain words and a "Try again" button.
- *Normal:* columns with cards. A very long title is cut to one or two lines with an
  ellipsis; the full title shows in a tooltip. A column with hundreds of cards still
  scrolls smoothly.

### Interactions
- Click a card: the task page opens.
- Type in the search box: cards filter as you type; the counts show the filtered numbers.
- Choose a project: only that project's cards show; "All projects" resets.
- Click "Show all (N)" in `done` or `cancelled`: the column lists every card; the
  control then reads "Show latest 20".
- Scroll a column: only that column moves. Scroll sideways (trackpad or shift + wheel):
  the whole board moves.
- Changes in the folder (a task changes status) move its card without a manual reload.

### Shared widgets and status colors
- Widgets: task card, status tag, project tag, empty state, skeleton, alert, scroll
  containers, text input, select.
- Status colors: all six statuses (each column title and each card's status tag use
  the color of that status) and the human marker color.

### Checked by hand
1. The window opens dark when the Mac is set to dark, and light when set to light.
2. All six columns are in the stated order with correct counts.
3. A card shows ID, title, status tag, project tag; a card with dependencies shows
   "waits on N"; a human task shows the human marker.
4. A long title is cut with an ellipsis and does not push the card wider.
5. A column with many cards scrolls on its own; the title stays in view.
6. Narrowing the window makes the board scroll sideways; the filter row wraps and
   nothing is clipped.
7. `done` and `cancelled` show at most 20 cards and "Show all (N)" shows the rest.
8. Typing in search and choosing a project change the cards and counts.
9. Clicking a card opens the task page.
10. The status colors are the same as on the other pages and readable in both modes.

## Gardener panel

### Purpose
The gardener panel shows, read only, what the gardener (the clean-up helper that fixes
small findings in the code) is doing: whether it is running, how long ago it last ran,
and the pull request it has open. A person opens it to know whether a clean-up waits
for them to merge.

### What is shown
- Status line: "Idle" or "Running", then "last run N days ago" ("last run today",
  "last run 1 day ago", or "never ran" when it has not run yet).
- Open pull request: the title of the newest gardener record that has a pull request
  and is not finished (not done, not cancelled), with the link to the pull request.
  When there is none: "No open pull request".
- Records list, oldest first: for each gardener record its title, category and status tag.
- A count line: "N directories handled".
- Data comes from the gardener folder of the factory folder and the event log; the app
  only reads them.

### Layout
- A section panel on the Dashboard, below the dispatcher status, with the title "Gardener".
- Top: the status line. Below it: the open pull request line. Below it: the records
  list, which scrolls by itself after about 8 rows. The count line sits at the bottom.
- When the window is narrow the lines wrap; nothing is clipped.

### States
- *Loading:* a skeleton for the status line and one skeleton row.
- *Empty:* with no records: "The gardener has not made any change yet."; the status
  line still shows.
- *Error:* if the folder cannot be read: an alert "Could not read the gardener" with the
  reason in plain words and a "Try again" button; a damaged file is skipped, not an error.
- *Normal:* the status line, the pull request line and the records. A long title is cut
  with an ellipsis and shows in full in a tooltip.

### Interactions
- Click the pull request link: it opens in the browser.
- Click a record: its task page opens (read only).
- The panel refreshes when the folder changes, without a manual reload.
- There is no button that starts, stops, edits, merges or deletes anything; the panel
  never changes a gardener file.

### Shared widgets and status colors
- Widgets: section panel, status tag, empty state, skeleton, alert, link.
- Status colors: "Running" uses the doing color, "Idle" the neutral color; a record's
  status tag uses the same colors as the Board.

### Checked by hand
1. The panel is titled "Gardener" and shows "Idle - last run N days ago" with a gardener that is not running.
2. While a gardener run is on, the line reads "Running" in the doing color.
3. With no run ever, it reads "Idle - never ran".
4. An open gardener pull request shows its title and a working link; with none it says "No open pull request".
5. Records are listed oldest first with category and status tag.
6. A long title is cut with an ellipsis and does not widen the panel.
7. No control on the panel changes anything.
8. Light and dark modes both read well.
