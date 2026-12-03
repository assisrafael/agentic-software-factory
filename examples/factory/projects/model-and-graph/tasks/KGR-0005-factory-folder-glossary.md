---
status: todo
repo: .
depends_on: []
touches: [README.md, CLAUDE.md, packages/sf/README.md, packages/sf/CLAUDE.md, packages/sf/config.example.yml, packages/sf/commands/, docs/, packages/sf/src/lib.ts]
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
