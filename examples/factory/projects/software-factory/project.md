---
id: SF
status: done
priority: high
merge: manual               # the engine is not tested yet; switch to auto once the smoke test exists
repos: [https://github.com/assisrafael/agentic-software-factory]
---

# software-factory

## Goal
The workspace is one public git monorepo, `assisrafael/agentic-software-factory`, that publishes the factory as a Claude plugin (`sf`) any user can install in their own workspace to run their own software factories, and the factory improves itself with it. Done when, from a clean machine and an empty workspace: the plugin installs from the repo's marketplace (`/plugin install sf --marketplace assisrafael/agentic-software-factory`) and includes the sidebar mod; `/sf:factory:init` scaffolds a factory; a project can be planned, approved and built end to end against a repo cloned into `.repos/`; a docs site is published; CI is green; and this factory's own improvement project is a project in the sample factory that builds the monorepo.

## Non-goals
- No hosted or multi-user service; the factory runs on the user's own machine.
- No rewrite of the dispatcher on the Agent SDK; what ships stays plain, dependency-free JavaScript for Node (the TypeScript sources are bundled by a dev-only build).
- No compatibility layer or migration path from the `asf` plugin; `sf` is an independent replacement.
- No separate npm publication of the engine.
- No full tutorials or video docs; the docs site stays small.
- No change to how agents do their work (scout, builder, reviewer, resolver, planner behavior) beyond what packaging, repo resolution and the retro improvements of milestone 10 require.

## Layout of the monorepo
The monorepo root is the workspace folder itself (the clone in `.repos/agentic-software-factory`), with pnpm workspaces:
- `packages/sf/` (exists): the plugin that ships, with everything in one folder: the engine and agents (TypeScript sources in `src/`, bundled JavaScript in `dist/`, committed), the commands in `commands/<scope>/<action>.md`, the sidebar mod in `hooks/` and `types/` (it reads the engine's `view.mjs`), the rules (`README.md`, `CLAUDE.md`), `config.example.yml`, `LICENSE` and `.claude-plugin/` (manifest and a local marketplace). The marketplace entry points here and only here, so nothing else reaches the install cache.
- `packages/core/` (planned, milestone 1): `@software-factory/core`, the shared TypeScript library (parsing of task, project and config files, repo resolution). `packages/sf/` depends on it as a workspace dependency (`workspace:*` in its `package.json`); the build bundles it into `packages/sf/dist/`, since only `packages/sf/` is installed.
- `packages/docs/` (planned, milestone 8): the docs site.
- `examples/factory/` (exists): the sample factory (`config.yml`, `projects/`, `tasks/`, `.dispatcher/` gitignored), including this improvement project. It is part of the monorepo but not of any package.
- `.repos/` and `.worktrees/` at the root, gitignored: cloned repos and every builder's worktree.

## Milestones
0. **Bootstrap (done by hand, before approval, not a task):** create the GitHub repo and move this workspace into it with one import commit: `factory-definition` into `packages/sf/` (the sidebar mod included), `factory-control` into `examples/factory/`, `todo-app` and `notes-app` into `.repos/`, a pnpm workspace file, `.gitignore`, and the dispatcher running from the new layout via `FACTORY_CONTROL`. In-flight tasks and worktrees of TODO and NOTE are disrupted on purpose; fix them by hand.
1. **TypeScript, core library and build:** convert the engine and agents in `packages/sf/src/` from `.mjs` to TypeScript (a `tsconfig`, strict type checking in CI); extract file parsing, config loading and task/project access into `packages/core/` (`@software-factory/core`, a workspace dependency of `packages/sf`), used by the engine, `view.mjs` and `watch.mjs`; add `pnpm build`, an esbuild bundle of each entry point (`dispatch`, `view`, `watch`, `metrics`, and the agents) into `packages/sf/dist/*.mjs` with no runtime dependencies, committed, with CI failing when `dist/` is out of date; point the commands, the sidebar mod and the READMEs at `dist/`; unit-tested with `node:test`. Split it into small tasks, converting one module at a time while the bundle keeps working. Depends on 0.
2. **Locations and repo resolution:** the engine finds the plugin root and the factory folder from the environment or the workspace (already done: `$FACTORY_CONTROL`, else the current folder when it has `config.yml` and `projects/`, else the monorepo's `examples/factory/`; keep it working when moving to `core`); a task's `repo:` is a name (`.repos/<name>`), a GitHub URL, or an absolute path; a missing repo blocks the task with a clear message; one shared `.worktrees/` at the workspace root for every repo, including the monorepo itself; the dispatcher no longer clones at run time. Depends on 1.
3. **Plugin package:** `packages/sf/` is already an installable plugin named `sf` (manifest, a local marketplace inside `packages/sf/`, the commands `/sf:<scope>:<action>`, including the interviews `/sf:project:plan` and `/sf:task:add`, the dispatcher commands running the engine from the plugin path, the sidebar mod bundled). Remaining: a marketplace entry at the repo root pointing at `packages/sf/`, so `/plugin install sf --marketplace assisrafael/agentic-software-factory` works; the rules ship in the plugin and agents read them from there plus an optional `RULES.md` in the factory folder for per-factory conventions. Depends on 2.
4. **Init and cloning:** `/sf:factory:init` scaffolds a factory folder (`config.yml` from the template, `projects/`, `tasks/`, `RULES.md`, a format version) in the user's workspace and creates `.repos/`; the planner and the init command clone missing repos into `.repos/` (the engine never clones at run time). Depends on 3.
5. **Versioning, migration and self-restart:** a format version in the factory folder; `/sf:factory:migrate` upgrades `config.yml` and project and task files and shows what changed; the dispatcher restarts itself on a plugin version change once in-flight agents finish (running `pnpm build` first when the sources are newer than `dist/`), and refuses to run on an unsupported format with a clear message. Depends on 3 and 4.
6. **Sidebar mod:** already bundled in the plugin (`packages/sf/hooks/`, reading the engine's `view.mjs`, with a planner indicator). Remaining: it must find `view.mjs` and the factory folder from the plugin and factory locations of milestones 2 and 3 instead of relative paths from the session folder. Depends on 2.
7. **Sample factory and tests:** make `examples/factory/` a neutral sample (the improvement project, the todo and notes projects with relative repo names and no personal paths); `node:test` unit tests across the engine; a smoke test that runs a dry-run and a pass with a fake agent against the sample factory; GitHub Actions running the type check, tests, lint, the `dist/` freshness check, `claude plugin validate` and the smoke test. Depends on 3 and 4.
8. **Docs site:** a small static site from the README and rules (getting started, concepts, commands, config reference), published with GitHub Pages. Depends on 3 to 5.
9. **Publish:** (the MIT LICENSE exists at the root and in `packages/sf/`) package READMEs, marketplace validation, an install test from a clean workspace, release `v0.1.0`. Depends on 3 to 8.
10. **Retro improvements (from the NOTE and TODO retro):** the dispatcher wakes when any agent finishes and polls every minute by default, so stages stop waiting for a 5-minute poll; the view flags an active project whose tasks are all done so it gets closed; the planner declares `touches` for files that tasks share; metrics stops listing project files as removed tasks; the dispatcher detects and resolves merge conflicts on approved PRs whatever the merge mode; human tasks (`assignee: human`, an optional `check:` command) so that steps only a person can do, such as enabling Pages or fixing a token, are planned, shown in the needs-you list and verified; the sidebar opens a task or project in a details overlay when clicked; the dispatcher's sleep becomes event-driven (timers and watchers, with the safety-net interval) instead of a polling loop. Depends on the TypeScript conversion of the files each one edits (milestone 1).

## Repos and stack
- One repo, `https://github.com/assisrafael/agentic-software-factory` (cloned to `.repos/agentic-software-factory`), pnpm workspaces; every task targets it.
- The engine, agents and core library are TypeScript, bundled by esbuild (a dev dependency only) into dependency-free JavaScript ES modules in `packages/sf/dist/`, which is what the plugin runs and what is committed; the mod stays TSX on the Claude Code mod API; `node:test` for tests (Node 26 runs TypeScript directly, so tests need no build); `pnpm` workspaces; GitHub Actions for CI; a static site generator for the docs, chosen in milestone 8.
- The dispatcher runs from the main checkout of the monorepo and restarts itself when the plugin version changes, accepting that a bad merge to the engine can break the running factory. Tasks that touch `packages/sf/` therefore need tests and the smoke test to pass in review, and `merge: manual` is the fallback for risky ones.

## Decisions
- **Monorepo contents:** the plugin (with the sidebar mod inside), a shared library and a docs site, plus the sample factory  and the improvement project inside it. The sample factory is in the repo but never in the installed plugin.
- **Marketplace points at `packages/sf/` only:** installs copy the plugin folder, so the sample factory and the other packages are excluded.
- **Short plugin name `sf`:** actions are commands named `/sf:<scope>:<action>` (`/sf:dispatcher:start`, `/sf:project:approve`, `/sf:factory:init`), plus `/sf:status`, including the interviews `/sf:project:plan` and `/sf:task:add`.
- **The sidebar mod ships inside the plugin:** it is useless without the engine, so it is not a separate package.
- **Merge mode can be overridden:** per project (`merge:` in `project.md`) and per task; the task wins over the project, the project over `config.yml`.
- **Independent from `asf`:** a replacement with its own conventions; no compatibility layer.
- **TypeScript source, bundled to plain JavaScript:** the engine and the core library are written in TypeScript and bundled with esbuild into `packages/sf/dist/`, so the installed plugin has no runtime dependencies, is not a separate npm package and is not on the Agent SDK.
- **`packages/core/` is a workspace dependency, bundled at build time:** `packages/sf/package.json` depends on `@software-factory/core` with `workspace:*`; the bundle inlines it, so users never install it.
- **`dist/` is committed:** the marketplace installs from the git repo, so the bundle must be in it; CI checks that `pnpm build` leaves no diff. The dispatcher runs the built output, so a merged engine change needs a rebuild before the dispatcher restarts (milestone 5).
- **Init command creates the factory folder:** `/sf:factory:init`, then `/sf:dispatcher:start` runs the engine from the plugin.
- **Rules ship in the plugin, per-factory overrides in `RULES.md`:** the plugin cache is read-only and versioned.
- **Versioned factory folder with `/sf:factory:migrate`:** formats can change between plugin versions.
- **Dispatcher restarts itself on a version change:** after in-flight agents finish.
- **Public GitHub marketplace, new repo `assisrafael/agentic-software-factory`:** needs a LICENSE, a README and a stable name.
- **Repo references:** by name (`.repos/<name>`), GitHub URL (cloned to `.repos/<name>`) or absolute path for repos already on the machine.
- **Cloning by the planner or the init command, never by the dispatcher at run time:** a missing repo blocks the task with a clear message.
- **One shared, gitignored `.worktrees/` at the root:** for every repo, so the monorepo's own worktrees are never nested inside it.
- **Run from the main checkout:** merged engine changes apply on restart; guarded by tests, the smoke test and `merge: manual` for risky tasks.
- **pnpm workspaces** over npm workspaces.
- **Start fresh with one import commit:** `factory-definition` and `factory-control` keep their own histories only as the old local repos.
- **Cutover now, accepting disruption:** no waiting for TODO and NOTE to finish.
- **Tests:** `node:test` unit tests plus a sample-factory smoke test, with CI on GitHub Actions.
- **Docs site:** small and static, published with GitHub Pages.
- **MIT license:** the public repo and the plugin are MIT-licensed; the LICENSE file is in place.
- **TODO and NOTE continue in place:** both projects keep running under `examples/factory/`, building the repos in `.repos/`.
- **The factory improves itself:** this is a project in the sample factory with the monorepo as its target repo.

## Open questions
- [x] Milestone 0 (the bootstrap and cutover) is done: the monorepo is pushed to `https://github.com/assisrafael/agentic-software-factory` as one import commit (`44f2543`). The old repos were kept as copies outside this workspace.
- [x] License: MIT.
- [x] The todo and notes projects continue under `examples/factory/`, with their repos in `.repos/`.
- [x] The shared library is `packages/core/`, a workspace dependency of `packages/sf` that is bundled into `packages/sf/dist/` at build time; the engine moves to TypeScript with an esbuild bundle (decided).

## History
- 2026-12-02 02:38 status: planning
- 2026-12-02 02:39 planner started
- 2026-12-02 02:41 planner wrote 27 task(s) (SF-0001-sf-core-config-parsing .. SF-0027-release-v0-1-0); project paused: inspect the tasks, then `project resume SF`
- 2026-12-02 02:43 status: planning
- 2026-12-02 02:46 planner started
- 2026-12-02 02:49 planner wrote 37 task(s) (SF-0001-sf-core-scaffold .. SF-0037-release-v0-1-0); project paused: inspect the tasks, then `project resume SF`
- 2026-12-02 09:02 status: planning
- 2026-12-02 09:13 planner started
- 2026-12-02 09:15 planner wrote 34 task(s) (SF-0001-typescript-toolchain .. SF-0034-release-v0-1-0); project paused: inspect the tasks, then `project resume SF`
- 2026-12-02 09:18 status: active
- 2026-12-05 01:35 status: done
