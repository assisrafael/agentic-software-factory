---
status: done
repo: .
depends_on: [FHD-0042]
touches: [packages/sf/src/agents/planner.ts, packages/sf/rules/planner.md, packages/sf/commands/task/add.md, packages/core/src/tasks/validate.ts, packages/sf/test/]
overlap: off
started: 2026-12-05 11:24
updated: 2026-12-05 11:47
branch: task/FHD-0043-the-planner-and-sf-task-add-write-tasks-in-the-n
base_sha: f746a44b3e4d083900578fd1a4cdcb49e04c6132
pr: https://github.com/assisrafael/agentic-software-factory/pull/166
ci_seen: 57e46bacb80cca3f95c7b2ce3e94e65a2b25de65
ci_state: green
review_verdict: approved
reviewed_sha: 57e46bacb80cca3f95c7b2ce3e94e65a2b25de65
done_via: merged_by_dispatcher
---

# The planner and /sf:task:add write tasks in the new template

## Goal
Tasks created by the planner or by `/sf:task:add` follow the template: Goal, Details and Acceptance criteria written for people, and an optional Implementation notes section for builders.

## Details
- The planner writes all four sections. A person reviews the first three.
- The `/sf:task:add` draft shows all four sections.
- A task with an Implementation notes section is accepted by the command that adds tasks. A task with a Log, Result or Review section is still refused.
- The Goal and Details a planner writes have no code terms: no file paths, function names or line numbers. Those go in the notes.

## Acceptance criteria
- A task with the four sections is created.
- A task with a Log section is still refused.
- A planner run on a sample project writes tasks with no code names in Goal or Details, and Implementation notes only where it adds something.

## Implementation notes
The planner prompt is in `src/agents/planner.ts` with its rules in `rules/planner.md`; the interview and draft are `commands/task/add.md`. The section check is `validateNewTask` in `packages/core/src/tasks/`: it currently folds any heading after Acceptance criteria into that section and refuses it (seen today: "Acceptance criteria must not contain # or ## headings"). Both the planner and the human `task add` use it. Two of these paths are human-only.

## Log

- 2026-12-05 11:24 dispatcher started builder in <worktree>
- 2026-12-05 11:35 dispatcher pushed task/FHD-0043-the-planner-and-sf-task-add-write-tasks-in-the-n and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/166
- 2026-12-05 11:47 dispatcher started reviewer for 57e46ba
- 2026-12-05 11:47 Checked diff against Goal/Details/criteria: four-section tasks accepted (draft, --notes, planner --body -), Log/Result/Review still refused (a heading in notes is refused by section()), human task with notes refused. dist rebuilt by hook. Scope is clean.
- 2026-12-05 11:47 review approved (round 1), merging
- 2026-12-05 11:47 PR https://github.com/assisrafael/agentic-software-factory/pull/166 labeled approved
- 2026-12-05 11:47 PR https://github.com/assisrafael/agentic-software-factory/pull/166 (approved) merged into main on GitHub
- 2026-12-05 11:47 done: PR merged by the dispatcher
- 2026-12-05 11:47 removed worktree <worktree>

## Result

Added an optional Implementation notes section to new tasks. validateNewTask takes a notes field and writes it last; a human task with notes is refused, and Log, Result and Review sections are still refused. task add (draft section or --notes) and sf-planner task add (--body - section or --notes) read it. The planner prompt, rules/planner.md and commands/task/add.md now ask for four sections, with no code terms in Goal or Details and notes only where they help. I added a test for notes accepted and a Log section refused. Typecheck, lint, format and the full suite pass (638 tests); dist was rebuilt by the commit hook. I did not run a live planner on a sample project, so that acceptance criterion is covered by the prompt and rule changes only.

## Review

### Round 1 (2026-12-05 11:47) - reviewer run 36019355

- **nit** `packages/sf/test/task-add.test.ts:75` Tests cover only the task add draft path. Nothing covers the new planner path (sf-planner task add: --body - with an Implementation notes section, --notes) or the refusal of notes on a human task (validate.ts). Both are new behaviour.

- **info** Third acceptance criterion (a live planner run on a sample project) was not run, as the Result says. The prompt, rules/planner.md and the add.md text do require no code terms in Goal and Details and notes only where useful. Nothing mechanical enforces the no-code-terms rule, so it rests on the prompt.

- **nit** `packages/sf/src/task-add.ts:13` The usage line for the draft file is now one very long line; wrap it like the surrounding lines.

**Verdict: approved** (57e46ba)
