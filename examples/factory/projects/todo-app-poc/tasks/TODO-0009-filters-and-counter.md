---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
---

# Filters and items-left counter

## Goal
Filter links (All / Active / Completed) and an "N items left" counter.

## Details
- Filter links use `hx-get`, `hx-target="#todo-list"` and `hx-push-url` so the URL reflects the filter (`/?filter=active`). Loading the URL directly shows the same filtered page.
- The counter shows the number of active todos with correct pluralization ("1 item left", "2 items left"). It must update after add, toggle and delete, using out-of-band swaps (`hx-swap-oob`) from those existing endpoints.
- The selected filter is visually marked (class `selected`).

## Acceptance criteria
- Filtering and counter updates work without a reload, including deep links.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
