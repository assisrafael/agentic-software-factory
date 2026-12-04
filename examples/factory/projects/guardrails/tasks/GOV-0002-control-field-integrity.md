---
status: done
repo: .
depends_on: [RVW-0015, RVW-0017]
touches: [packages/sf/src/agents/, packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/core/src/tasks/, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:14
updated: 2026-12-03 23:19
branch: task/GOV-0002-control-field-integrity
base_sha: a69737ad00ed4408d4ec596edc85276faa99269a
pr: https://github.com/assisrafael/agentic-software-factory/pull/94
ci_state: green
review_verdict: approved
reviewed_sha: 54ac2b66d6a2d39499c8057c00dd27c285fde26c
rework_round: 1
rework_reason: review
---

# Agents can only reach the control folder through their role CLI

## Goal
A builder, reviewer, resolver or planner cannot approve, merge, reschedule or edit any task or project other than through its role CLI, which is bound to its own task or project.

## Details
RVW-0015 and RVW-0017 give each role a CLI and make the dispatcher ignore agent edits of the task file. Until now the rule "an agent does not edit the control folder" is still a prompt instruction plus a revert after the fact. This task enforces it before the fact and tests the bypasses. Re-read the results of RVW-0015 and RVW-0017 first; shrink or close parts they already cover.

- **Tool permissions:** start each `claude -p` agent with deny rules for writing under the control folder (`projects/`, `tasks/`, `config.yml`, `.dispatcher/`) and for running the engine's own commands (`dispatch.mjs`) and the other roles' CLIs, while allowing its own role CLI. First verify the exact syntax and what the installed `claude` supports (`--disallowedTools` or a per-run settings file with path and command patterns); document what is and is not enforceable.
- **Read-only task file while an agent runs:** the dispatcher sets the task file to mode 444 for the run and restores it after (it writes by rename into the folder, so the write module of RVW-0002 is not blocked).
- **Per-role registry:** one table of the verbs and fields each role may use (builder: `log`, `assumption`, `result`, `blocked`; reviewer: `finding`, `verdict`; resolver: `log`, `blocked`; planner: `task add`, `log`), shared by the CLIs, the consolidation and the tests, and described in `docs/GUARDRAILS.md` (replacing the gap about prompt-only rules).
- **Backstop:** the snapshot-and-revert of RVW-0015 stays: any change to a control field made outside the CLI is reverted and logged with the field and the agent.
- **Isolation note (design only):** a short section in `docs/GUARDRAILS.md` on what these layers cannot stop (the agent runs as the dispatcher's OS user and has Bash) and what would (a separate user or a sandbox or container per agent), with the cost. No code for it in this task.

## Acceptance criteria
- Tests with a fake agent: writing `review_verdict: approved` or `status: done`, editing `depends_on`, `merge:` or another task's file, running `dispatch.mjs`, or running another role's CLI is refused or reverted and logged; the allowed verbs pass.
- The task file is read-only during a run and writable again after it, also after the agent is killed.
- `docs/GUARDRAILS.md` states what is enforced, what is only detected and what is not covered.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 23:07 dispatcher started builder in <worktree>
- 2026-12-03 23:11 assumption: Deny-rule syntax (Edit(//abs/**), Bash(cmd *)) follows Claude Code permission rules; tests check generated args, not a live claude run
- 2026-12-03 23:11 assumption: Snapshot backstop still covers only the agent's own task file; other tasks/project.md are covered by deny rules only (documented gap)
- 2026-12-03 23:12 dispatcher started reviewer for f70f2f4
- 2026-12-03 23:14 Ran pnpm lint, format:check, typecheck, test (388 pass), build:check and smoke: all pass; git status clean afterwards. Mode 444 lock/unlock, kill recovery, revert logging with role, docs and isolation note look correct. Not run: install-test, live claude.
- 2026-12-03 23:14 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 23:14 dispatcher started builder in <worktree>
- 2026-12-03 23:16 assumption: Deny syntax verified live with claude -p: only Edit(path) rules apply to files (Write/NotebookEdit rules are rejected), so the guard now emits Edit rules only
- 2026-12-03 23:17 dispatcher started reviewer for 54ac2b6
- 2026-12-03 23:19 Round 2: pnpm lint, format:check, typecheck, test (390 pass), build:check and smoke all pass; git status clean afterwards. Both round-1 must-fix items are resolved: Bash deny rules narrowed to 'node *dispatch.mjs*' and '<plugin>/dist/*', with a test that git/cat/node on relative dist files are not denied; tests now match rules against another task's file, project.md, config, engine and other-role CLI commands; deny syntax verified with claude and recorded in GUARDRAILS.md. Not run: install-test, live claude.
- 2026-12-03 23:19 review approved (round 2), waiting for your merge
- 2026-12-03 23:19 PR https://github.com/assisrafael/agentic-software-factory/pull/94 labeled approved
- 2026-12-03 23:19 PR https://github.com/assisrafael/agentic-software-factory/pull/94 (approved) merged into main on GitHub
- 2026-12-03 23:19 done: PR merged by the dispatcher
- 2026-12-03 23:19 removed worktree <worktree>

## Result

Rework round 1: Bash deny rules narrowed to 'node *dispatch.mjs*' and 'node <plugin>/dist/*' so git/cat on dist files are allowed; deny syntax verified with the installed claude (only Edit rules work for files, Write/NotebookEdit rules were invalid and are dropped), recorded in docs/GUARDRAILS.md; new tests match rules against another task's file, project.md, config, engine and other-role commands, and dist git ops; nits fixed (plain assertion, Object.entries lookup, registry wording). pnpm test 390 pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/94

## Review

### Round 1 (2026-12-03 23:14) - reviewer run 9a57764b

- **must-fix** `packages/sf/src/agents/guard.ts:30` The Bash deny rules 'Bash(*dispatch.mjs*)' and 'Bash(*/dist/*.mjs*)' match any command line that merely mentions such a path, not only one that runs the engine. In this repo builders and resolvers must handle packages/sf/dist/*.mjs (rebuilt and committed on every change): 'git add/diff/checkout --ours packages/sf/dist/dispatch.mjs', 'cat', 'node packages/sf/dist/view.mjs' would all be denied, so a resolver cannot settle a dist/ merge conflict file by file and a builder cannot run the built engine. Also any target repo with a dist/*.mjs is affected. Narrow the rules to the actual invocation ('Bash(node *dispatch.mjs*)' and the plugin's own dist folder resolved from ROOT, not a generic '*/dist/*.mjs*'), and add a test that git operations on dist files are not denied.

- **must-fix** `packages/sf/test/control-guard.test.ts:54` Acceptance criterion 1 asks for tests where 'editing another task's file, running dispatch.mjs, or running another role's CLI is refused or reverted and logged'. The tests only assert that rule strings are present in the generated argv; nothing exercises a rule match against such a command or path, and editing another task's file has no test at all (the snapshot backstop covers only the agent's own task file, so deny rules are the only layer). The task Details also require verifying the deny syntax against the installed claude first; the builder's own assumption in the Log says it did not ('tests check generated args, not a live claude run'). 'claude --help' here confirms --disallowedTools takes comma or space separated patterns like 'Bash(git *)', but not the '//abs/**' path form or whether a bare '/dir' pattern covers the directory. Verify once with the installed claude (or cite the permissions doc) and record the result in docs/GUARDRAILS.md, and add a test that the rules cover another task's file path (projects/<p>/tasks/<other>.md) and project.md.

- **nit** `packages/sf/test/control-guard.test.ts:57` The assertion is garbled: `Write(/${path.join(control,p)}/**`.replace(/\*\*$/, '**') + ')'` replaces '**' with '**' and the '|| p === "config.yml"' makes it vacuous for config.yml (which has no '/**' rule). Write it plainly: for each path assert Edit/Write/NotebookEdit with both the bare and '/**' forms, and for config.yml only the bare form.

- **nit** `packages/sf/src/lib.ts:624` The role lookup 'Object.values(AGENT_ROLES).find((_, i) => readRecord(Object.keys(AGENT_ROLES)[i] as string, name))' indexes two separate enumerations; use Object.entries(AGENT_ROLES).find(([kind]) => readRecord(kind, name))?.[1].

- **nit** `packages/sf/src/journal.ts:63` ROLE_REGISTRY is described as the single table the CLIs, consolidation, deny rules and tests read, but only planner-cli.ts reads it; the other CLIs and the consolidation still read ROLE_VERBS, and guard.ts uses ROLES. Either make those read the registry or reword the comment and docs/GUARDRAILS.md. Also the docs table lists the planner as 'task add, log, assumption' (task text says 'task add, log'); fine, but keep consistent.

**Verdict: changes_requested** (f70f2f4)

### Round 2 (2026-12-03 23:19) - reviewer run 3b80e22b

- **nit** `packages/sf/README.md:289` The Control folder guard section is stale after the round-1 rework: it says the deny rules cover 'Edit, Write and NotebookEdit' (only Edit rules are emitted; Write/NotebookEdit rules are rejected by claude) and 'Bash runs of dispatch.mjs and any dist/*.mjs' (the rule is now 'node *dispatch.mjs*' and 'node <plugin>/dist/*'). Line 294 also still says ROLE_REGISTRY is 'read by the CLIs, the consolidation and the tests'; only planner-cli.ts and the tests read it (docs/GUARDRAILS.md was reworded correctly). Align the README with docs/GUARDRAILS.md.

- **nit** `packages/sf/src/journal.ts:57` The ROLE_REGISTRY comment is wrapped oddly and the round-1 nit about the 'single table' claim is only fixed in GUARDRAILS.md. Acceptable, but the README (see other finding) still claims it. Also guard.ts emits an unneeded 'Edit(<config.yml>/**)' rule.

**Verdict: approved** (54ac2b6)
