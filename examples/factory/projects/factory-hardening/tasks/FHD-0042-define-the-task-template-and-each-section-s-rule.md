---
status: done
repo: .
depends_on: []
touches: [packages/sf/rules/common.md, packages/sf/README.md]
overlap: off
started: 2026-12-05 11:09
updated: 2026-12-05 11:24
branch: task/FHD-0042-define-the-task-template-and-each-section-s-rule
base_sha: d8a837c15ba89846164ceeb748b59b3107d5f280
pr: https://github.com/assisrafael/agentic-software-factory/pull/163
ci_seen: e78470ba4de3b3a964ecb318f025823596db260f
ci_state: green
review_verdict: approved
reviewed_sha: e78470ba4de3b3a964ecb318f025823596db260f
done_via: merged_by_dispatcher
---

# Define the task template and each section's rules

## Goal
There is one written definition of a task's sections, who each is for and what goes in each, so planners, builders and reviewers follow the same rules.

## Details
- Goal, Details and Acceptance criteria are written for PMs, QAs and stakeholders. They say what a person will see change, with no code terms.
- Goal: the outcome and why it matters, in one to three sentences.
- Details: what changes for a person, what is out of scope, the limits, and the decisions already made.
- Acceptance criteria: observable checks, each something a person can see or a command can show. "Repo checks pass" is implied and not repeated.
- Implementation notes is optional and always last. It is for builders and engineers: files, functions, approach, pitfalls and a link to the finding behind the task. Names are preferred over line numbers, which go stale.
- The notes are hints. The Goal, Details and Acceptance criteria are the contract.
- A human task has no implementation notes: its Details are the steps for the person.
- The frontmatter field `touches` stays the list of files the scheduler uses; it is not prose.
- Existing tasks keep their form. Only new tasks follow the template.
- The README and any other document that describes a task link to the definition and do not repeat it.

## Acceptance criteria
- The definition names the four sections, who each is for, and what each may and may not contain.
- No other document in the repository repeats the template.

## Implementation notes
`packages/sf/rules/common.md` is the single copy of the template today (it says Goal and Details, with the acceptance criteria folded into Details). Replace that part, and make the "Task file format" section of `packages/sf/README.md` link to it.

## Log

- 2026-12-05 11:09 dispatcher started builder in <worktree>
- 2026-12-05 11:19 assumption: Implementation notes is defined in the template but not added to the task add draft template, because the task-add and planner CLIs parse only Goal, Details and Acceptance criteria and would fold the section into Acceptance criteria; CLI support is a follow-up
- 2026-12-05 11:19 dispatcher pushed task/FHD-0042-define-the-task-template-and-each-section-s-rule and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/163
- 2026-12-05 11:24 dispatcher started reviewer for e78470b
- 2026-12-05 11:24 review approved (round 1), merging
- 2026-12-05 11:24 PR https://github.com/assisrafael/agentic-software-factory/pull/163 labeled approved
- 2026-12-05 11:24 PR https://github.com/assisrafael/agentic-software-factory/pull/163 (approved) merged into main on GitHub
- 2026-12-05 11:24 done: PR merged by the dispatcher
- 2026-12-05 11:24 removed worktree <worktree>

## Result

Task template now defined once in packages/sf/rules/common.md ('Task sections'): four sections, audience, what each may contain, human tasks, touches. README links to it; commands/task/add.md and the planner prompt now point to it instead of repeating it. dist rebuilt. typecheck, lint, format:check, build:check pass; pnpm test 637/637 pass. Follow-up: task add / sf-planner do not yet accept an Implementation notes section.

## Review

### Round 1 (2026-12-05 11:24) - reviewer run 004116f8

- **nit** `packages/sf/rules/common.md:30` The template now lists '## Implementation notes', but task add and sf-planner (task-add.ts, planner-cli.ts) parse only Goal, Details and Acceptance criteria, so a new task cannot carry the section yet. The builder logged this as a follow-up and the task does not require CLI support, but it needs its own task.

- **info** Acceptance criteria met. common.md 'Task sections' names the four sections, their audience and what each may contain, and covers human tasks and touches. README, commands/task/add.md and the planner prompt link to it and no longer repeat it. I found no other copy of the template. dist is rebuilt and the CI checks are green.

**Verdict: approved** (e78470b)
