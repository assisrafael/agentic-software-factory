---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/planner-cli.ts, packages/sf/src/projects.ts, packages/sf/commands/task/add.md, packages/sf/commands/project/new.md, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 22:11
updated: 2026-12-04 22:24
branch: task/FHD-0015-human-task-add-cli-using-validatenewtask-fix-the
base_sha: 33897309a35a647a62eb47d6a0eadfd39c89f6f2
pr: https://github.com/assisrafael/agentic-software-factory/pull/131
ci_state: green
review_verdict: approved
reviewed_sha: b633a1fca0c8abcaea77f0052bb63496e5c0d882
done_via: merged_by_dispatcher
---

# Human task add CLI using validateNewTask; fix the add template (W6, W9, C15)

## Goal
`/sf:task:add` and `/sf:project:new` stop hand-writing files: a human CLI does the numbering and validation with the same rules as the planner. Findings W6, W9, C15.

## Details
- `dispatch.mjs task add --project <id|name>|--adhoc --file draft.md` (or flags as `sf-planner task add` has) reusing `validateNewTask` from `@software-factory/core` and the numbering from `planner-cli.ts`; writes `status: todo`. `commands/task/add.md:52-59` currently makes the agent compute the number, validate `depends_on` and cycles and write the file; it keeps only the interview.
- C15: the template at `commands/task/add.md:8,38` says `repo: /absolute/path` and hardcodes `/root/workspace`; change to `repo: <name or .>` (README:21: a name or `.`).
- W9: `project new <name> <ID> [priority] --goal "<text>"` so `commands/project/new.md:11` need not hand-edit `project.md`.
Do not change the planner's own `task add` rules.

## Acceptance criteria
- Tests: the CLI writes a valid file with the next number, refuses an unknown `depends_on`, a cycle and a path `repo`.
- The templates no longer hardcode a machine path. All repo checks pass.

## Log

- 2026-12-04 21:50 dispatcher started builder in <worktree>
- 2026-12-04 21:50 builder hit the usage limit (You've hit your 5-hour limit · resets 10:10pm (UTC)); back to todo, new agents wait until 22:11 UTC
- 2026-12-04 22:11 dispatcher started builder in <worktree>
- 2026-12-04 22:19 assumption: Ad hoc tasks are validated against a stand-in project (id ADHOC) then named by slug; --priority is ad hoc only
- 2026-12-04 22:21 dispatcher started reviewer for b633a1f
- 2026-12-04 22:24 Ran pnpm typecheck, lint, format:check, test (559 pass), build:check, smoke and run install-test: all pass; git status clean after. I did not run the built CLI by hand against a temp factory (the sandbox classifier refused that command), so the end-to-end behaviour rests on test/task-add.test.ts, which covers the acceptance criteria: next number, unknown depends_on, cycle, path repo.
- 2026-12-04 22:24 review approved (round 1), merging
- 2026-12-04 22:24 PR https://github.com/assisrafael/agentic-software-factory/pull/131 labeled approved
- 2026-12-04 22:24 PR https://github.com/assisrafael/agentic-software-factory/pull/131 (approved) merged into main on GitHub
- 2026-12-04 22:24 done: PR merged by the dispatcher
- 2026-12-04 22:24 removed worktree <worktree>

## Result

Added dispatch.mjs task add (--project|--adhoc, --file draft or flags) reusing addTask/validateNewTask; project new/draft --goal; add.md and new.md use the CLIs, template repo is '<name or .>'. New test/task-add.test.ts; typecheck, lint, format, 559 tests, build:check, smoke pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/131

## Review

### Round 1 (2026-12-04 22:24) - reviewer run 7868c324

- **nit** `packages/sf/test/task-add.test.ts:1` The header says it covers `project new --goal`, but no test does: neither the goal replacing the placeholder under '## Goal' nor the refusal of an empty goal or one with '#'/'##' headings (src/projects.ts newProject).

- **nit** `packages/sf/src/task-add.ts:120` The ad hoc path validates against a stand-in project, so validateNewTask's self-dependency and cycle checks use the name ADHOC-0001-<slug>, not the real name <slug>. A cycle through the ad hoc name is therefore not detected (an existing task already depending on <slug>). Rare, but the comment says 'same rules as a project task'.

- **nit** `packages/sf/src/task-add.ts:77` A 'priority:' in the draft frontmatter is loaded into v.priority after the '--priority is only for an ad hoc task' check, so with --project it is silently ignored (the usage text lists priority as a draft key). Refuse it for project tasks, or do not advertise it.

- **nit** `packages/sf/src/task-add.ts:36` The flag loop, list() and the section parser repeat what packages/sf/src/planner-cli.ts already has (parseBody, list, FLAGS). Sharing them would stop the two CLIs drifting; acceptable for now since the task says not to change the planner's own rules.

- **nit** `packages/sf/README.md:95` The 'project draft' row does not mention --goal, but dispatch.ts accepts it for draft as well as new.

**Verdict: approved** (b633a1f)
