---
id: SF
status: draft
priority: high
repos: [/root/workspace]
---

# software-factory

## Goal
The workspace is one public git monorepo, `assisrafael/agentic-software-factory`, that publishes the factory as a Claude plugin (`sf`) any user can install in their own workspace to run their own software factories, and the factory improves itself with it. Done when, from a clean machine and an empty workspace: the plugin installs from the repo's marketplace (`/plugin install sf --marketplace assisrafael/agentic-software-factory`); `/sf:init` scaffolds a factory; a project can be planned, approved and built end to end against a repo cloned into `.repos/`; the sidebar mod installs separately; a docs site is published; CI is green; and this factory's own improvement project is a project in the sample factory that builds the monorepo.

## Non-goals
- No hosted or multi-user service; the factory runs on the user's own machine.
- No rewrite of the dispatcher on the Agent SDK; the engine stays plain, dependency-free Node scripts.
- No compatibility layer or migration path from the `asf` plugin; `sf` is an independent replacement.
- No separate npm publication of the engine.
- No full tutorials or video docs; the docs site stays small.
- No change to how agents do their work (scout, builder, reviewer, resolver, planner behavior) beyond what packaging and repo resolution require.

## Layout of the monorepo
The monorepo root is the workspace folder itself (`/root/workspace`), with pnpm workspaces:
- `packages/sf/`: the plugin that ships (engine, agents, skills, rules, config template, `.claude-plugin/plugin.json`). The marketplace entry points here and only here, so nothing else reaches the install cache.
- `packages/sf-mod/`: the sidebar mod, its own plugin.
- `packages/sf-core/`: the shared library (parsing of task, project and config files, repo resolution) used by the engine, the dashboard and the mod.
- `packages/docs/`: the docs site.
- `examples/factory/`: the sample factory (today's `factory-control`: `config.yml`, `projects/`, `tasks/`, `.dispatcher/` gitignored), including this improvement project. It is part of the monorepo but not of any package.
- `.repos/` and `.worktrees/` at the root, gitignored: cloned repos and every builder's worktree.

## Milestones
0. **Bootstrap (done by hand, before approval, not a task):** create the GitHub repo and move this workspace into it with one import commit: `factory-definition` into `packages/sf/` (and the mod into `packages/sf-mod/`), `factory-control` into `examples/factory/`, `todo-app` and `notes-app` into `.repos/`, a pnpm workspace file, `.gitignore`, and the dispatcher running from the new layout via `FACTORY_CONTROL`. In-flight tasks and worktrees of TODO and NOTE are disrupted on purpose; fix them by hand.
1. **Shared library:** extract file parsing, config loading and task/project access into `sf-core`, used by the engine, `view.mjs`, `watch.mjs` and the mod; unit-tested with `node:test`. Depends on 0.
2. **Locations and repo resolution:** the engine finds the plugin root and the factory folder from the environment or the workspace; a task's `repo:` is a name (`.repos/<name>`), a GitHub URL, or an absolute path; a missing repo blocks the task with a clear message; one shared `.worktrees/` at the workspace root for every repo, including the monorepo itself; the dispatcher no longer clones at run time. Depends on 1.
3. **Plugin package:** `packages/sf/` as an installable plugin named `sf`; marketplace entry at the repo root pointing at it; skills renamed to `/sf:...`; the rules ship in the plugin and agents read them from there plus an optional `RULES.md` in the factory folder for per-factory conventions; the start and stop skills run the engine from the plugin path. Depends on 2.
4. **Init and cloning:** `/sf:init` scaffolds a factory folder (`config.yml` from the template, `projects/`, `tasks/`, `RULES.md`, a format version) in the user's workspace and creates `.repos/`; the planner and the init skill clone missing repos into `.repos/` (the engine never clones at run time). Depends on 3.
5. **Versioning, migration and self-restart:** a format version in the factory folder; `/sf:migrate` upgrades `config.yml` and project and task files and shows what changed; the dispatcher restarts itself on a plugin version change once in-flight agents finish, and refuses to run on an unsupported format with a clear message. Depends on 3 and 4.
6. **Sidebar mod package:** `packages/sf-mod/` as a separate plugin on `sf-core`, working with the plugin and factory locations of milestones 2 and 3. Depends on 1 and 2.
7. **Sample factory and tests:** make `examples/factory/` a neutral sample (the improvement project, the todo and notes projects with relative repo names and no personal paths); `node:test` unit tests across the engine; a smoke test that runs a dry-run and a pass with a fake agent against the sample factory; GitHub Actions running tests, lint, `claude plugin validate` and the smoke test. Depends on 3 and 4.
8. **Docs site:** a small static site from the README and rules (getting started, concepts, commands, config reference), published with GitHub Pages. Depends on 3 to 5.
9. **Publish:** LICENSE, package READMEs, marketplace validation, an install test from a clean workspace, release `v0.1.0`. Depends on 3 to 8.

## Repos and stack
- One repo, `/root/workspace` (`https://github.com/assisrafael/agentic-software-factory`), pnpm workspaces; every task targets it.
- The engine and agents stay dependency-free Node (ES modules); the mod stays TSX on the Claude Code mod API; `node:test` for tests; GitHub Actions for CI; a static site generator for the docs, chosen in milestone 8.
- The dispatcher runs from the main checkout of the monorepo and restarts itself when the plugin version changes, accepting that a bad merge to the engine can break the running factory. Tasks that touch `packages/sf/` therefore need tests and the smoke test to pass in review, and `merge: manual` is the fallback for risky ones.

## Decisions
- **Monorepo contents:** the plugin, the sidebar mod, a shared library and a docs site, plus the sample factory (today's `factory-control`) and the improvement project inside it. The sample factory is in the repo but never in the installed plugin.
- **Marketplace points at `packages/sf/` only:** installs copy the plugin folder, so the sample factory and the other packages are excluded.
- **Short plugin name `sf`:** commands read `/sf:init`, `/sf:plan-project`.
- **Independent from `asf`:** a replacement with its own conventions; no compatibility layer.
- **Engine as plain Node scripts in the plugin:** keeps it dependency-free, not a separate npm package and not on the Agent SDK.
- **Init skill creates the factory folder:** `/sf:init`, then the start skill runs the engine from the plugin.
- **Rules ship in the plugin, per-factory overrides in `RULES.md`:** the plugin cache is read-only and versioned.
- **Versioned factory folder with `/sf:migrate`:** formats can change between plugin versions.
- **Dispatcher restarts itself on a version change:** after in-flight agents finish.
- **Public GitHub marketplace, new repo `assisrafael/agentic-software-factory`:** needs a LICENSE, a README and a stable name.
- **Repo references:** by name (`.repos/<name>`), GitHub URL (cloned to `.repos/<name>`) or absolute path for repos already on the machine.
- **Cloning by the planner or the init skill, never by the dispatcher at run time:** a missing repo blocks the task with a clear message.
- **One shared, gitignored `.worktrees/` at the root:** for every repo, so the monorepo's own worktrees are never nested inside it.
- **Run from the main checkout:** merged engine changes apply on restart; guarded by tests, the smoke test and `merge: manual` for risky tasks.
- **pnpm workspaces** over npm workspaces.
- **Start fresh with one import commit:** `factory-definition` and `factory-control` keep their own histories only as the old local repos.
- **Cutover now, accepting disruption:** no waiting for TODO and NOTE to finish.
- **Tests:** `node:test` unit tests plus a sample-factory smoke test, with CI on GitHub Actions.
- **Docs site:** small and static, published with GitHub Pages.
- **The factory improves itself:** this is a project in the sample factory with the monorepo as its target repo.

## Open questions
- [ ] Milestone 0 (the bootstrap and cutover) is manual and must be done before approval: the planner and builders need the monorepo to exist as a git repo at `/root/workspace` with the new layout. Do it, then tick this and update `repos:` if the path changed.
- [ ] Which LICENSE for the public repo (for example MIT or Apache-2.0)? Milestone 9 needs the answer; tick this once decided and record it under Decisions.
- [ ] The todo and notes projects are in flight and will be disrupted by the cutover. Tick this once you have decided what happens to them: continue under `examples/factory/` with repos in `.repos/`, or cancel the unfinished tasks.

## History
