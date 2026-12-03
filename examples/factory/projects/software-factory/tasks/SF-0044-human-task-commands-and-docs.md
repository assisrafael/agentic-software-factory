---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/29
repo: .
depends_on: [SF-0042]
touches: [packages/sf/commands/task/done.md, packages/sf/commands/task/add.md, packages/sf/README.md, README.md]
started: 2026-12-02 17:28
updated: 2026-12-02 17:48
branch: task/SF-0044-human-task-commands-and-docs
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 30bb2c687a6055e33e6192f575d82c1ba155fcfa
---

# Commands and docs for human tasks

## Goal
`/sf:task:done` closes a human task, `/sf:task:add` knows about human prerequisites, and the README documents human tasks.

## Details
- **`/sf:task:done ‹task name›`** (`commands/task/done.md`, like the other task commands, with the argument shown in the description): runs `node ${CLAUDE_PLUGIN_ROOT}/src/dispatch.mjs task done <task>` (the TypeScript build's path once it exists), reports in one line, and only runs when the user typed it or asked for it. If the task has a `check:`, say that the dispatcher may also close it by itself.
- **`/sf:task:add`:** the interview asks whether a human has to do something first (repo settings, secrets, token permissions, DNS, accounts, approvals); if so it offers to add a human task (`assignee: human`, a clear instruction list, an optional `check:` command) and makes the new task depend on it.
- **README:** a section on human tasks (format, scheduling, `check:`, the attention list, closing), the new command in the command tables of both READMEs, and the field in the task format.

## Acceptance criteria
- `commands/task/done.md` exists, validates (`claude plugin validate packages/sf`) and its description starts with the argument.
- The READMEs describe human tasks and list `/sf:task:done`; `/sf:task:add` mentions the prerequisite question.
- No change to other commands.

## Log

- 2026-12-02 17:28 dispatcher started builder in <worktree>
- 2026-12-02 17:40 assumption: engine PR #23 already documented format and `check:`; only gaps filled. NEEDS YOU line documented as SF-0043's behaviour (not yet merged)
- 2026-12-02 17:40 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/29
- 2026-12-02 17:30 dispatcher started reviewer for 30bb2c6
- 2026-12-02 17:31 review approved (round 1), waiting for your merge
- 2026-12-02 17:31 PR https://github.com/assisrafael/agentic-software-factory/pull/29 labeled approved
- 2026-12-02 17:47 resolve requested by hand: merged origin/main cleanly into the branch (ea85d19); the new tip gets a new review
- 2026-12-02 17:47 pushed task/SF-0044-human-task-commands-and-docs; the approved label is off until the new tip is approved
- 2026-12-02 17:48 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 17:48 done: PR merged
- 2026-12-02 17:48 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 17:30) - approved
Reviewed the branch commit 30bb2c6 (4 files, +22/-3). The range from the task's base_sha also shows unrelated main commits (#23, #25, #26, #18); the branch's own change is only that commit.
- Checks: `claude plugin validate packages/sf` passed (one advisory about an install line in the README, unrelated). `pnpm typecheck` and `pnpm lint` are clean. `pnpm test` passes (115 tests, 0 fail). `git diff --summary` shows no mode changes. `git status` is clean.
- Acceptance: `commands/task/done.md` exists and its description starts with `‹task name›`. It runs `dist/dispatch.mjs task done`, replies in one line, runs only on request, and mentions the `check:` auto-close. Both READMEs list `/sf:task:done`. `/sf:task:add` has the prerequisite question and the example frontmatter. No other command changed.
- nit: `packages/sf/README.md:51` states the NEEDS YOU attention list for human tasks as current behaviour. `view.ts` (attention, lines 258-285) does not list open human tasks yet, so this holds only once SF-0043 merges. The builder logged this assumption. Fine if SF-0043 lands first; otherwise reword it.
- nit: `commands/task/done.md` says "Do not use the `asf` plugin and do not write memories", matching the other commands. No action needed.
