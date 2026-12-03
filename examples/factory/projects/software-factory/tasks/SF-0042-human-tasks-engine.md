---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/23
repo: .
depends_on: [SF-0011, SF-0008]
touches: [packages/sf/src/pass.mjs, packages/sf/src/pass.ts, packages/sf/src/projects.mjs, packages/sf/src/projects.ts, packages/sf/src/dispatch.mjs, packages/sf/src/dispatch.ts, packages/sf/src/lib.mjs, packages/sf/src/lib.ts, packages/sf/src/metrics.mjs, packages/sf/src/metrics.ts]
started: 2026-12-02 16:14
updated: 2026-12-02 16:42
branch: task/SF-0042-human-tasks-engine
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 50c6ea28416cfb99e1b9e3d598971a402b720a78
conflict_round: 1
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

## Log

- 2026-12-02 16:14 dispatcher started builder in <worktree>
- 2026-12-02 16:40 assumption: a check's environment is minimal (PATH, HOME, LANG, LC_ALL, TZ, USER, TMPDIR, FACTORY_CONTROL); failed checks add one aggregated quiet line per pass; a human task's wait time runs from the eligible event (dependencies done) to done
- 2026-12-02 16:40 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/23
- 2026-12-02 16:16 dispatcher started reviewer for 6c6ace0
- 2026-12-02 16:16 review approved (round 1), waiting for your merge
- 2026-12-02 16:17 PR https://github.com/assisrafael/agentic-software-factory/pull/23 labeled approved
- 2026-12-02 16:27 PR https://github.com/assisrafael/agentic-software-factory/pull/23 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:27 merging the base branch conflicted in packages/sf/dist/dispatch.mjs, packages/sf/dist/metrics.mjs, packages/sf/src/dispatch.ts, packages/sf/src/metrics.ts, packages/sf/src/pass.ts; started a resolver (round 1 of 5)
- 2026-12-02 16:28 conflicts resolved at 50c6ea2; the new tip gets a new review
- 2026-12-02 16:28 pushed task/SF-0042-human-tasks-engine to PR https://github.com/assisrafael/agentic-software-factory/pull/23
- 2026-12-02 16:28 dispatcher started reviewer for 50c6ea2
- 2026-12-02 16:29 review approved (round 1), waiting for your merge
- 2026-12-02 16:29 PR https://github.com/assisrafael/agentic-software-factory/pull/23 labeled approved
- 2026-12-02 16:42 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 16:42 done: PR merged
- 2026-12-02 16:42 removed worktree <worktree>

## Result
Implemented in src/human.ts (checks, `task done`), pass.ts, dispatch.ts, metrics.ts, `human.check_timeout_seconds` config, README section "Human tasks". typecheck, test (102 pass) and build pass; dist committed.

## Review

### Round 1 (2026-12-02 16:16) - approved
Checks: `pnpm typecheck`, `pnpm test` (102 pass, 0 fail) and `pnpm build:check` (dist matches the build) all pass; `git status` clean.
All Details and acceptance criteria are met: human tasks skip scout/builder/slot/footprint (pass.ts), dependents wait, check runs with timeout, minimal env and 1/min throttle, `task done` refuses agent and finished tasks, metrics exclude human tasks from agent figures, README and config documented, tests cover each listed case.
- nit: packages/sf/README.md ("By hand"): says `node src/dispatch.ts task done`, while the task and the usage strings say `dispatch.mjs`; pick one form consistently.
- nit: packages/sf/src/human.ts: new file and core config files are not listed in the task's `touches`; harmless but the list is out of date.
- nit: packages/sf/src/human.ts `collectHumanChecks`: checks run synchronously (spawnSync) in the pass, so several slow checks can block a pass for N x timeout; acceptable at the 20 s default.
- 2026-12-02 merge main: resolved src/dispatch.ts, src/pass.ts, src/metrics.ts by taking main's oxfmt formatting and re-applying this task's changes (task subcommand in usage, isHuman branch in pass, human flag in metrics); dist rebuilt with pnpm build.

### Round 1 (2026-12-02 16:28) - approved
Tip 50c6ea2 (after the merge of main). Checks all pass: `pnpm typecheck` clean, `pnpm test` (102 pass, 0 fail), `pnpm lint` clean, `pnpm format:check` ("All matched files use the correct format."), `pnpm build:check` (dist matches the build); `git status` clean, no mode changes besides new files (644).
The merge kept the task's behaviour: isHuman branch in pass.ts, `task done` in dispatch.ts, human flag excluded from agent rows in metrics.ts, collectHumanChecks called each pass. Acceptance criteria met.
- nit: packages/sf/src/dispatch.ts:8 and packages/sf/README.md ("By hand"): the usage says `node src/dispatch.ts task done`, the task says `dispatch.mjs`; pick one form (carried over from the earlier review).
- nit: packages/sf/src/human.ts `collectHumanChecks`: checks run with spawnSync inside the pass, so several slow checks can block a pass for N x timeout.
- nit: the task's `touches` omits human.ts and the test file.
