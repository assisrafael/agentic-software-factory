# Knowledge graph: the factory's linked data

The factory already is a graph; it is stored as files and strings.

## Nodes and where they come from

| Node | Source |
|---|---|
| Project | `projects/*/project.md` frontmatter |
| Task | every `tasks/*.md` frontmatter |
| Repo, Branch, Worktree | `repo`, `branch`, `worktree` fields; git |
| Pull request | `pr` field; GitHub |
| Commit | `base_sha`, `reviewed_sha` |
| File | `touches`; `git diff` of the branch |
| Agent run | `.dispatcher/` records, `events.jsonl` |
| Check, ruleset | GitHub (required check `checks` on `main`) |

## Edges

| Edge | Stored as | Durable? |
|---|---|---|
| project membership | file location and task-name prefix | yes |
| `depends_on` | list of names or ids | yes, can dangle |
| `blocked_dep` | name | yes |
| task -> branch, PR, worktree | frontmatter | yes |
| task -> commit | `base_sha`, `reviewed_sha` | yes |
| task -> files | `touches` (+ scouted flag) | yes (declared), partly observed |
| "held by" | computed each pass from footprints | no |
| task -> events | `task` key in `events.jsonl` | append-only |

## Gaps

1. **No single queryable view.** Answering "which tasks touch `packages/sf/src/merge.ts`?" or "what blocks the most work?" means reading many files.
2. **Name strings can dangle.** `depends_on` to a renamed or missing task is only found by `project list` checks, not enforced.
3. **Computed edges are ephemeral.** The overlap hold, the reason a task waits, are visible only in a log line or the sidebar.
4. **Knowledge is trapped in prose.** Assumptions, review findings and decisions cannot be linked to the files or commits they concern.
5. **Cross-repo and cross-project links** exist (`depends_on`, `repos:`) but have no overview.

## Implemented: the graph projection

Gaps 1 to 3 and 5 are covered by a generated, read-only projection (`buildGraph` in `packages/core/src/graph/`):

- `dispatch graph` prints a summary; `--json` the full graph (`{ nodes, edges, computedAt }`); `--dot` Graphviz DOT (`dispatch graph --dot | dot -Tsvg`).
- The pass writes `.dispatcher/graph.json` atomically; `view graph` serves it to the sidebar (or builds it when no pass has run yet).
- Nodes: `project`, `task`, `repo`, `branch`, `worktree`, `pr`, `commit`, `file`. Edges: `member_of`, `depends_on`, `blocked_by`, `in_repo`, `on_branch`, `in_worktree`, `has_pr`, `based_on`, `reviewed_at`, `touches`, and the computed `held_by` and `waiting_on` (from `taskPhase`, marked `computed`).
- An edge whose target does not exist (a renamed or missing task) carries `dangling: true`.
- Nothing reads the graph to decide anything; markdown, git and GitHub stay the sources of truth. Agent runs, checks and typed findings (gap 4) are not in it yet.

## Direction (proposal, not decided)

- Keep markdown, git and GitHub as the sources of truth. Do not add a database.
- Generate a **read-only projection**: one `graph.json` (nodes with type and id, edges with type, plus a `computedAt`), built by a function in `packages/core`, exposed through `view` (the sidebar already reads tasks and projects that way).
- Include the computed edges (held by, waiting on) in the projection so they are inspectable.
- Make validation a by-product: dangling `depends_on`, duplicate ids, tasks without a project folder, PR fields pointing nowhere.
- Later, parse Review `must-fix`/`nit` entries and Log `assumption:` lines into typed nodes linked to task and file.
