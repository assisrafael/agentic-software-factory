# Task trackers: the adapter interface and the Jira design

How the factory reads work from an external tracker and shows progress back, and how a Jira adapter would plug in.

**No Jira code exists.** Only the GitHub Issues adapter is implemented. Everything under "Jira design" below is a design, not behavior; nothing in the engine talks to Jira, and no setting selects it.

Source: `packages/sf/src/tracker/` (`adapter.ts`, `map.ts`, `github-read.ts`, `import.ts`, `mirror.ts`, `comments.ts`) and the `tracker` settings in `packages/sf/config.example.yml`.

## Why an interface

The task files remain the factory's source of truth. A tracker is a source of new tasks and a place to show status. The adapter shape uses neutral terms (item, key, status, priority, labels) so a second tracker means one more implementation: the task store, the import and the sync do not change.

## The interface

`TrackerAdapter` in `adapter.ts`:

| Member | Purpose |
|---|---|
| `name` | Short name, also the id prefix (`GH`, `PROJ`). |
| `listItems()` | Candidate items as the tracker returns them (`TrackerItem`: `key`, `title`, `body`, `labels`, `open`, `url`, `author`). |
| `idFor(key)` | Stable task id for an item key. |
| `toTask(item)` | Pure mapping to `MappedTask` (`id`, `title`, `priority`, `status`, `project`, `depends_on`, `touches`, `notes`). |
| `postStatus(key, status)` | Show the task status on the item. |
| `postComment(key, text)` | Add a comment. |
| `postLink(key, link)` | Attach a link (pull request, branch). |

Statuses are `todo | doing | review | done | blocked`; priorities `low | medium | high | critical`. Mapping is pure: no network, no files. Failures never change a task: a failed fetch leaves tasks untouched, a failed write-back is logged and retried on a later pass.

In the GitHub code the interface is the contract and the read, mirror and comment modules implement its parts directly with `gh` through the engine runner (`run()`); a Jira adapter would implement the interface and the same modules would call it.

## Stable ids

An id is the tracker prefix plus the tracker's own key, never the title: `GH-123` for issue 123, `PROJ-45` for Jira issue `PROJ-45`. Jira keys already carry a project prefix, so `idFor('PROJ-45')` returns `PROJ-45` unchanged (no `PROJ-PROJ-45`). The id is the task file name's stem, so it stays valid when the title is edited. An imported task is never rewritten: later edits to the item change nothing. A key already imported is skipped.

## Statuses

GitHub maps by label through `tracker.status_labels` and `tracker.priority_labels`. Jira has workflow statuses, each in a status category (To Do, In Progress, Done), and workflows differ per project. Proposed mapping, configurable per status name:

| Factory status | Jira status (default by category) |
|---|---|
| `todo` | category To Do |
| `doing` | category In Progress, not a review or blocked name |
| `review` | a status named in a configured `review` list (for example "In Review") |
| `done` | category Done |
| `blocked` | a configured list (for example "Blocked", or the Jira flag) |

Rules: an explicit name mapping wins over the category; an unmapped status reads as no status (the import makes a `todo` task, as GitHub does without a label). Importing always starts at `todo`; status is read for display, not to start work. On write-back the factory status is translated to a Jira **transition**, not a field write: the adapter lists the item's available transitions, picks the one whose target status is mapped to the wanted factory status, and skips (logs) when none is reachable from the current status. Priority maps from the Jira priority name (Highest/High/Medium/Low/Lowest) to the four factory priorities, with a settings override.

## Links and parents as dependencies

Today dependencies come from a fenced `factory` block at the end of the body (`depends_on`, `touches`, `project`); bare numbers get the id prefix. For Jira, the same block works unchanged, and links could add to it:

| Jira relation | Factory meaning |
|---|---|
| Issue link "is blocked by" (inward) | `depends_on` the linked key |
| Issue link "blocks" (outward) | the other item depends on this one; nothing recorded here |
| Sub-task / child of an epic | parent is not a dependency; optionally the parent key becomes a label or note |
| Sub-tasks of a parent that is imported | open choice: a parent may `depends_on` its children |
| "relates to", "duplicates", other types | ignored, with a note |

Link-derived dependencies are only used when they name an item that is imported (or importable) under the same prefix; a link to another Jira project's key gets that key as the id and stays unmet until it is imported. A conflict between the block and the links takes the union, and notes say so.

## Write-back

| Action | GitHub (implemented) | Jira (design) |
|---|---|---|
| Status | swap the status label | transition (see Statuses) |
| Pull request link | comment on the issue | remote link (`/issue/{key}/remotelink`) plus a comment |
| Result | comment, once, redacted, capped at 4000 characters | comment, once, same redaction and cap |
| Close | the pull request body carries `Fixes #n`; GitHub closes on merge | a transition to a Done status after merge, never before |

Posted comments and the last status mirrored are recorded in factory state (`tracker-comments.json`, `tracker-mirror.json`), so each is sent once, even after a restart. Only imported tasks (those with an `issue:` URL) are written back to. Jira Cloud comments use Atlassian Document Format; the adapter, not the caller, converts text.

## Rate limits

GitHub: the list request sends the saved ETag as `If-None-Match`; a 304 costs no quota. Errors, including a rate limit, are logged and nothing changes.

Jira: no ETags on search, so the design is to poll with a JQL filter on `updated >= <last sync>` and keep a cursor in factory state; honor `Retry-After` on HTTP 429 (back off until then, then retry on a later pass, no tight loop); cap pages per pass (as GitHub caps at 20); batch nothing that could partly succeed without a record of what did. The sync interval is the dispatcher pass, so the default load is one search per pass.

## Trust

An issue is text from outside the factory and steers an agent that can write code, so who may import is a gate. Items are kept only when the author passes `tracker.authors` (`collaborators`, `any`, or a list), the same check as `feedback.authors`; each rejected author is logged once. Pull requests are dropped. Jira design: the author is the reporter's account id or email; "collaborators" has no direct equivalent, so the setting would be a list of account ids or a Jira group, and the default would stay closed (no import until configured). Credentials come from the environment (an API token), never from a task or the item; request bodies and comments pass through the same redaction as other agent output. Item bodies are treated as data: a factory block is parsed, never executed, and a malformed one gives no dependencies and a note, not an error.

## What exists and what does not

| Piece | State |
|---|---|
| Adapter interface and pure mapping | implemented |
| GitHub read, import, label mirror, comments | implemented |
| Jira adapter, Jira settings, Jira auth | **not implemented**; design only |
| Choosing an adapter by setting | not implemented (the engine calls the GitHub code directly) |
