# Changelog

## 0.1.0 (unreleased until tagged)

First release of the `sf` plugin and the monorepo that publishes it.

### Plugin (`packages/sf`)
- Installable from the repo's marketplace: `/plugin install sf --marketplace assisrafael/agentic-software-factory`; the sidebar mod ships inside the plugin.
- Commands `/sf:<scope>:<action>`: `factory:init`, `factory:migrate`, `project:*` (new, plan, approve, pause, resume, done, cancel), `task:*` (add, cancel, done, resolve), `dispatcher:*` (start, stop, pause, resume, restart), `doctor` and `status`.
- Engine and agents (scout, planner, builder, reviewer, resolver) in TypeScript, bundled by esbuild into dependency-free `dist/*.mjs` (committed).
- Dispatcher: event-driven wake-ups, 1-minute poll default, overlap serialization with per-task and per-project override, merge conflict resolution on approved PRs in every merge mode, CI and PR signals, do-not-merge guard, human tasks (`assignee: human`, `check:`), handling of human PR feedback.
- Factory folder: format version, `/sf:factory:migrate`, refusal to run on an unsupported format, self-restart on a plugin version change.
- Repo resolution by name (`.repos/<name>`), GitHub URL or absolute path; one shared `.worktrees/`; the planner and init clone missing repos.
- Agents read the plugin's rules plus an optional `RULES.md` in the factory folder.

### Monorepo
- `packages/core` (`@software-factory/core`): shared parsing, config and location library, bundled into the plugin.
- `packages/docs`: VitePress docs site generated from the READMEs, commands and config reference, published with GitHub Pages.
- `examples/factory`: neutral sample factory with the sample-app projects. The projects that built the factory itself were moved out as finished history into the control repository.
- CI: type check, lint, format, tests, `dist/` freshness, plugin validation, smoke test and clean-workspace install test.
