---
status: done
repo: .
depends_on: []
touches: [README.md, CLAUDE.md, packages/sf/README.md, packages/sf/CLAUDE.md, packages/sf/config.example.yml, packages/sf/commands/, docs/, packages/sf/src/lib.ts]
started: 2026-12-03 17:31
updated: 2026-12-03 17:35
pr: https://github.com/assisrafael/agentic-software-factory/pull/81
branch: task/KGR-0005-factory-folder-glossary
base_sha: 058ebd1bca71ff03f0d63d981921645f42fde128
ci_state: green
review_verdict: approved
reviewed_sha: 320169a18af472302bfffecd183d3d004439aa4a
---

# One name for the factory folder, and a glossary of the three places

## Goal
The folder that holds `config.yml`, `projects/`, `tasks/` and `.dispatcher/` is called "factory folder" everywhere, and a glossary tells the tool, the factory folder and the product repos apart.

## Details
Taxonomy gap 5 was worded as "one thing, three names", which is wrong. There are three different things, and only one of them has two names:

| Concept | What it is | Name |
|---|---|---|
| The tool | `packages/sf`: engine, commands, agents | "the plugin" (the code), "the dispatcher" (the running process) |
| The factory folder | where `config.yml`, `projects/`, `tasks/`, `rules` and `.dispatcher/` live (`examples/factory/` here) | **factory folder** (today also "control folder") |
| The product repos | what the tasks change (`.repos/<name>`, or `.` for this monorepo) | "repo" |

- **Choose "factory folder"** (the commands already say "Run from the factory folder"). Replace "control folder" in `packages/sf/README.md`, `commands/project/plan.md`, `commands/task/add.md`, comments and messages in `packages/sf/src/lib.ts`, and anywhere else a grep finds it.
- **Keep, and define in the glossary:** the environment variable `FACTORY_CONTROL` (a compatibility name; the code identifier `CONTROL` stays) and "control copy" (the dispatcher-owned copy of a task or project file in the factory folder, as opposed to the copy a builder's worktree holds, see `CLAUDE.md`).
- **Do not rename** the plugin, the engine or the dispatcher, and do not invent a term for the plugin: "factory definition" appears only in `docs/TAXONOMY.md` and is dropped there.
- **Monorepo note:** in this repo one checkout is both the plugin and the factory folder (`examples/factory/`); the glossary says so, since it is the source of the confusion.
- **Docs:** add the glossary to `docs/TAXONOMY.md` and correct its gap 5 to say what is true (two names for the factory folder, and the monorepo's double role).
- Docs, comments and message strings only; no behavior change.

## Acceptance criteria
- `grep -rni "control folder\|factory definition" README.md CLAUDE.md packages docs examples/factory/README.md` finds nothing outside the glossary entry that names the old term.
- `FACTORY_CONTROL` and "control copy" are defined in the glossary and still work as before (a test or a grep shows the variable is unchanged).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed if messages changed.

## Log

- 2026-12-03 17:31 dispatcher started builder in <worktree>
- 2026-12-03 17:45 builder opened PR #81; checks (lint, format, typecheck, test, smoke, build:check) pass
- 2026-12-03 17:34 dispatcher started reviewer for 320169a
- 2026-12-03 17:35 review approved (round 1), waiting for your merge
- 2026-12-03 17:35 PR https://github.com/assisrafael/agentic-software-factory/pull/81 labeled approved
- 2026-12-03 17:35 PR https://github.com/assisrafael/agentic-software-factory/pull/81 (approved) merged into main on GitHub
- 2026-12-03 17:35 done: PR merged by the dispatcher
- 2026-12-03 17:35 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:34) - approved

Acceptance criteria met. Checks run on 320169a: `pnpm lint`, `format:check`, `typecheck`, `test` (301 pass, 0 fail), `smoke` ("smoke test passed") and `build:check` all exit 0; `git status` clean afterwards.

- The `grep -rni "control folder\|factory definition" README.md CLAUDE.md packages docs examples/factory/README.md` finds only `docs/TAXONOMY.md:62`, the glossary entry that names the old term (allowed).
- `FACTORY_CONTROL` and the `CONTROL` identifier are untouched (the `lib.ts` diff is one comment line). Both `FACTORY_CONTROL` and "control copy" are defined in the glossary. No `dist/` change needed: `build:check` is clean.
- Glossary and corrected gap 5 in `docs/TAXONOMY.md` match the task's table and the monorepo note.
- Scope: `docs/` and `packages/sf/src/lib.ts` are human-only paths, but the task explicitly asks for these edits. The `packages/sf/package.json` description change ("factory definition" -> "software factory plugin") is needed to satisfy the grep over `packages`.
- nit: `packages/sf/src/lib.ts:51` still says "config.example.yml in the definition is the template". The task says not to invent a term for the plugin, so "in the plugin" fits. Not covered by the grep.
- nit: `packages/sf/README.md:3` still calls the package the factory's "*definition*" (same dropped term, not matched by the grep). Worth rewording to "the plugin".
- nit: `CLAUDE.md:18` says "the local (control) version"; it could say "control copy" to match the glossary term.
