---
status: todo
repo: /root/workspace
depends_on: [SF-0011, SF-0008, SF-0051]
touches: [packages/sf/src/pass.mjs, packages/sf/src/pass.ts, packages/sf/src/projects.mjs, packages/sf/src/projects.ts, packages/sf/src/dispatch.mjs, packages/sf/src/dispatch.ts, packages/sf/src/lib.mjs, packages/sf/src/lib.ts, packages/sf/src/metrics.mjs, packages/sf/src/metrics.ts]
---

# Human tasks in the engine

## Goal
A task with `assignee: human` is never started by the dispatcher, holds its dependents until it is done, completes itself when its optional `check:` passes, and can be closed with `dispatch task done <task>`.

## Details
Retro of the NAPD project: it stalled twice on things only a human can do (a token permission, enabling Pages), discovered only when a builder blocked. Human steps become tasks.

- **Format:** frontmatter `assignee: human` (default `agent`) and an optional `check: <shell command>`. The Details say what to do. `repo` is optional and ignored for human tasks. Document the fields in the README's task format.
- **Scheduler:** the pass never starts a scout, builder, reviewer or resolver for a human task, never counts it against agent slots, and never holds other tasks because of its `touches`. It stays `todo` until closed; its dependents wait for it as for any task.
- **Check:** each pass, for a human task whose dependencies are met and that has a `check:`, run the command in the factory folder with a timeout (default 20 seconds, `human.check_timeout_seconds` in `config.yml`) and no inherited secrets beyond the environment. Exit 0 sets `status: done` with a log line and the first line of output; anything else leaves it as it is and logs at most once per pass at a quiet level. Run it at most once a minute per task.
- **Closing by hand:** `node dispatch.mjs task done <task>` sets `status: done`, appends a log line `done by the human`, and refuses for tasks that are not human tasks or are already finished. (`/sf:task:done` is built in SF-0044.)
- **Metrics:** human tasks are listed with their wait time but excluded from builder, reviewer and rework figures, and from the first-pass rate.
- `project done` already refuses while a task is unfinished; keep that true for human tasks.

## Acceptance criteria
- Tests (`node:test`) cover: a human task never starts an agent and does not take a slot; its dependents are held until it is done; a passing check completes it, a failing or timed-out check does not; `task done` closes a human task and refuses an agent task; metrics leave human tasks out of agent figures.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.
