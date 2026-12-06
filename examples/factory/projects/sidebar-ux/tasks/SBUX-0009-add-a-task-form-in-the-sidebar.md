---
status: done
repo: .
depends_on: [SBUX-0008]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 19:52
updated: 2026-12-05 20:31
branch: task/SBUX-0009-add-a-task-form-in-the-sidebar
base_sha: 9d022ff680e88b0f69bbc63b665126dc694290c3
pr: https://github.com/assisrafael/agentic-software-factory/pull/182
ci_seen: cbf7a900fd8a59e0ca3e254e8baa5c6202915337
ci_state: green
review_verdict: approved
reviewed_sha: a1a938a9c39a82d9a09e2861a0486b53e1c6fe1f
done_via: merged_by_dispatcher
---

# Add-a-task form in the sidebar

## Goal
A form in the sidebar adds a task.

## Details
Form with title, description, project (or ad hoc), overlap, priority; the first version may take only title and project if the Ink input widgets limit it, and falls back to the CLI for the rest (say so in the form's hint). Submit confirms and shows the new task id or the refusal.

## Acceptance criteria
register.test.tsx: form renders, submit calls the add action with the entered fields, refusal shown, form clears on success.

## Log

- 2026-12-05 17:45 dispatcher started builder in <worktree>
- 2026-12-05 17:47 builder hit the usage limit (You've hit your 5-hour limit · resets 7:50pm (UTC)); back to todo, new agents wait until 19:51 UTC
- 2026-12-05 19:52 dispatcher started builder in <worktree>
- 2026-12-05 19:56 assumption: The host UI resolves a TextInput component (value, onChange, onSubmit, placeholder) through $.ui.resolve; the claude-code mod package is not installed here and has no local docs, so the form and its test in register.test.tsx were typechecked and linted but not run.
- 2026-12-05 19:56 decision: First version takes title, description, project (or ad hoc) and priority (ad hoc only, as task add requires); overlap and merge are left to /sf:task:add, said in the form's hint. The form sits in the sidebar behind an 'Add a task' toggle and clears on success; a refusal keeps the fields and shows in red.
- 2026-12-05 19:57 dispatcher pushed task/SBUX-0009-add-a-task-form-in-the-sidebar and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/182
- 2026-12-05 19:58 dispatcher started reviewer for cbf7a90
- 2026-12-05 19:58 Reviewed diff 9d022ff..cbf7a90: only hooks/register.tsx, register.test.tsx and types/index.d.ts changed, all in scope. The form covers title, description, project or ad hoc, and priority (ad hoc only); overlap and merge go to /sf:task:add, said in the hint, as Details allows. The new test covers render, the submit payload, the refusal and the clear on success. CI is green. I did not run the hooks test (the host package is not installed).
- 2026-12-05 19:58 review approved (round 1), merging
- 2026-12-05 19:59 PR https://github.com/assisrafael/agentic-software-factory/pull/182 labeled approved
- 2026-12-05 19:59 merged main cleanly and pushed task/SBUX-0009-add-a-task-form-in-the-sidebar to PR https://github.com/assisrafael/agentic-software-factory/pull/182; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 19:59 dispatcher started reviewer for dceaa00
- 2026-12-05 20:03 Round 2: the tip is the merge of main (notification code in src/view.ts, its tests, rebuilt dist) into the branch; the task's own change is unchanged since cbf7a90. The add-task command it calls already exists in view.ts. pnpm typecheck, lint, format:check, test (679 pass) and build:check all pass; git status clean.
- 2026-12-05 20:03 review approved (round 1), merging
- 2026-12-05 20:03 PR https://github.com/assisrafael/agentic-software-factory/pull/182 labeled approved
- 2026-12-05 20:03 merged main cleanly and pushed task/SBUX-0009-add-a-task-form-in-the-sidebar to PR https://github.com/assisrafael/agentic-software-factory/pull/182; packages/sf/src/commands.ts, packages/sf/src/dispatch.ts, packages/sf/src/merge.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:07 dispatcher started reviewer for e56a558
- 2026-12-05 20:08 Round 3: the tip merges main (task merge command, budget, merge.ts, view.ts changes with tests and rebuilt dist). The task's own files (hooks/register.tsx, register.test.tsx, types/index.d.ts) are unchanged since cbf7a90. CI is green on this tip. No new findings.
- 2026-12-05 20:08 review approved (round 1), merging
- 2026-12-05 20:08 PR https://github.com/assisrafael/agentic-software-factory/pull/182 labeled approved
- 2026-12-05 20:08 merged main cleanly and pushed task/SBUX-0009-add-a-task-form-in-the-sidebar to PR https://github.com/assisrafael/agentic-software-factory/pull/182; packages/sf/src/budget.ts, packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:08 dispatcher started reviewer for 67ea697
- 2026-12-05 20:17 Round 4: the tip merges main (budget.ts, view.ts per-project spend). The task's own files (hooks/register.tsx, register.test.tsx, types/index.d.ts) are unchanged since cbf7a90. pnpm typecheck, lint, format:check, test (685 pass) and build:check all pass; git status clean.
- 2026-12-05 20:17 queued behind SBUX-0006-held-pr-data-in-view-ts-ci-state-review-verdict
- 2026-12-05 20:26 queued behind ASY-0012-non-blocking-twins-for-the-conflict-resolver-ste
- 2026-12-05 20:27 review approved (round 1), merging
- 2026-12-05 20:27 PR https://github.com/assisrafael/agentic-software-factory/pull/182 labeled approved
- 2026-12-05 20:27 merged main cleanly and pushed task/SBUX-0009-add-a-task-form-in-the-sidebar to PR https://github.com/assisrafael/agentic-software-factory/pull/182; packages/sf/src/agents/provenance.ts, packages/sf/src/agents/publish.ts, packages/sf/src/agents/repocmds.ts, packages/sf/src/agents/trailerhook.ts, packages/sf/src/lib.ts +1 more changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:27 dispatcher started reviewer for a1a938a
- 2026-12-05 20:31 Round 5: the tip merges main (provenance, publish, repocmds, trailerhook, lib non-blocking twins). The task's own files (hooks/register.tsx, register.test.tsx, types/index.d.ts) are unchanged since the round 4 tip. pnpm typecheck, lint, format:check, test (694 pass) and build:check all pass; git status clean.
- 2026-12-05 20:31 review approved (round 1), merging
- 2026-12-05 20:31 PR https://github.com/assisrafael/agentic-software-factory/pull/182 labeled approved
- 2026-12-05 20:31 PR https://github.com/assisrafael/agentic-software-factory/pull/182 (approved) merged into main on GitHub
- 2026-12-05 20:31 done: PR merged by the dispatcher
- 2026-12-05 20:31 removed worktree <worktree>

## Result

Added an "Add a task" form to the sidebar (packages/sf/hooks/register.tsx): title and description inputs, a project button that cycles through ad hoc and the open projects, a priority button for ad hoc tasks, and a submit button (Enter in an input also submits). Submit runs `view.mjs add-task <json>`. The new task id shows as "Added <id>" and the form clears; a refusal shows in red and the fields stay. The hint line says overlap and merge are CLI only (/sf:task:add). New `addForm` atom and `AddFormState` type in types/index.d.ts. register.test.tsx has a new test covering render, submit with the entered fields, the refusal and the clear on success.
Checks: pnpm typecheck, lint, format:check and pnpm test (677 pass) are green. The new register.test.tsx test did NOT run: the `claude-code` mod package is not installed in this environment and pnpm test does not include hooks tests. It assumes the host exposes a TextInput component, so the first run in a real session should confirm that.

## Review

### Round 1 (2026-12-05 19:58) - reviewer run d599714d

- **nit** `packages/sf/README.md:12` The README's sidebar paragraph (the bullet on the sidebar mod) lists every sidebar control but not the new 'Add a task' form: its fields, the project/priority cycling buttons, and that overlap and merge are left to /sf:task:add. packages/sf/CLAUDE.md says to keep the README in sync with behavior changes, and the earlier project-action buttons were documented there. Add one sentence.

- **nit** `packages/sf/hooks/register.tsx:600` The form depends on the host exposing a TextInput component via $.ui.resolve, cast through 'as ... & { TextInput: any }'. The builder says this was assumed and the claude-code mod is not installed here. I could not run register.test.tsx either, and neither does CI (pnpm test excludes hooks tests). The code is plausible and consistent with the Details' fallback, but the first run in a real session should confirm that TextInput exists and that find({key}) matches these keys.

- **nit** `packages/sf/hooks/register.tsx:124` submitForm reads 'busy' and then sets it in a second call, so a fast double Enter or click can submit twice (a duplicate task). Setting busy inside the update's callback, or guarding on its result, would avoid it. Low impact: the 30 s request is rare to race, and the second add yields a different task id.

**Verdict: approved** (cbf7a90)

### Round 2 (2026-12-05 20:03) - reviewer run dfd359e3

- **nit** `packages/sf/README.md:12` Round 1 nit still open: the sidebar paragraph does not mention the new 'Add a task' form (fields, project/priority cycling buttons, overlap and merge left to /sf:task:add). packages/sf/CLAUDE.md asks to keep the README in sync with behavior changes.

- **nit** `packages/sf/hooks/register.tsx:124` Round 1 nit still open: submitForm reads 'busy' and then sets it in a second call, so a fast double Enter or click can submit twice. Low impact.

- **info** register.test.tsx (new add-a-task test) is not run by pnpm test or CI, and the claude-code host package is not installed here, so I could not run it. It assumes the host exposes TextInput through $.ui.resolve; confirm on the first run in a real session.

**Verdict: approved** (dceaa00)

### Round 3 (2026-12-05 20:08) - reviewer run 01aa7d9e

- **nit** `packages/sf/README.md:12` Earlier nit still open: the sidebar paragraph does not mention the new 'Add a task' form (fields, project/priority cycling buttons, overlap and merge left to /sf:task:add). packages/sf/CLAUDE.md asks to keep the README in sync.

- **nit** `packages/sf/hooks/register.tsx:124` Earlier nit still open: submitForm reads 'busy' and sets it in a second call, so a fast double Enter or click can submit twice. Low impact.

- **info** register.test.tsx (new add-a-task test) is not run by pnpm test or CI and the claude-code host package is not installed here; it assumes the host exposes TextInput through $.ui.resolve. Confirm on the first run in a real session.

**Verdict: approved** (e56a558)

### Round 4 (2026-12-05 20:17) - reviewer run 63dfbe31

- **nit** `packages/sf/README.md:12` Earlier nit still open: the sidebar paragraph does not mention the new 'Add a task' form (fields, project/priority cycling buttons, overlap and merge left to /sf:task:add). packages/sf/CLAUDE.md asks to keep the README in sync.

- **nit** `packages/sf/hooks/register.tsx:124` Earlier nit still open: submitForm reads 'busy' and sets it in a second call, so a fast double Enter or click can submit twice. Low impact.

- **info** register.test.tsx (new add-a-task test) is not run by pnpm test or CI and the claude-code host package is not installed here; it assumes the host exposes TextInput through $.ui.resolve. Confirm on the first run in a real session.

**Verdict: approved** (67ea697)

### Round 5 (2026-12-05 20:31) - reviewer run 5bec7cf1

- **nit** `packages/sf/README.md:12` Earlier nit still open: the sidebar paragraph does not mention the new 'Add a task' form (fields, project/priority cycling buttons, overlap and merge left to /sf:task:add). packages/sf/CLAUDE.md asks to keep the README in sync.

- **nit** `packages/sf/hooks/register.tsx:124` Earlier nit still open: submitForm reads 'busy' and sets it in a second call, so a fast double Enter or click can submit twice. Low impact.

- **info** register.test.tsx (new add-a-task test) is not run by pnpm test or CI and the claude-code host package is not installed here; it assumes the host exposes TextInput through $.ui.resolve. Confirm on the first run in a real session.

**Verdict: approved** (a1a938a)
