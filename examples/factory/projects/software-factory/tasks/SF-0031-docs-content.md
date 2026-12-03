---
status: done
repo: .
depends_on: [SF-0030]
touches: [packages/docs/]
started: 2026-12-03 02:33
updated: 2026-12-03 02:38
pr: https://github.com/assisrafael/agentic-software-factory/pull/52
branch: task/SF-0031-docs-content
base_sha: 7eac96114973158eb5635976602c56c4b1a39d87
ci_state: green
review_verdict: approved
reviewed_sha: 7e6755e5984ae9cf2e49b902d5fcfc9bd7de1895
---

# Docs content: getting started, concepts, commands, config reference

## Goal
The site tells a new user how to install, set up a factory and run a project, and documents every command and setting.

## Details
Getting started: install from the marketplace, `/sf:factory:init`, clone a repo into `.repos/`, `/sf:project:plan`, approve, `/sf:dispatcher:start`. Concepts: factory folder, projects, tasks and statuses, agents, merge modes, self-healing. Commands: one entry per `/sf:<scope>:<action>`, generated from the `commands/*.md` descriptions. Config reference: every key of `config.example.yml`, generated from it. Keep it short: no tutorials or videos.

## Acceptance criteria
- Every command in `packages/sf/commands/` and every key of `config.example.yml` appears on the site (a script or test checks it).
- `pnpm --filter docs build` passes.

## Log

- 2026-12-03 02:33 dispatcher started builder in <worktree>
- 2026-12-03 02:45 SF-0030's generator already produced Concepts/Commands/Config pages; added a hand-written Quick start and packages/docs/test/content.test.ts (every command and config key on the site). PR opened; build, tests, lint, typecheck pass.
- 2026-12-03 02:35 dispatcher started reviewer for 7e6755e
- 2026-12-03 02:36 review approved (round 1), waiting for your merge
- 2026-12-03 02:36 PR https://github.com/assisrafael/agentic-software-factory/pull/52 labeled approved
- 2026-12-03 02:38 done: PR merged
- 2026-12-03 02:38 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:35) - approved

Scope note: `git diff 7eac961..HEAD` lists 26 files, but `base_sha` is stale. `aeeaf2e` (#50), `eb8aa3e`, `26d02e8` and `df9ead9` are already on `origin/main`. The branch's own commit is `7e6755e`: `packages/docs/scripts/generate.mjs` and `packages/docs/test/content.test.ts`, all inside `touches: [packages/docs/]`.

Checks (all pass): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (219 pass, 0 fail, includes the new content tests), `pnpm --filter docs build` ("build complete in 1.17s"). `git status` is clean afterwards (generated pages are gitignored).

Acceptance criteria:
- Every command in `packages/sf/commands/` and every key of `config.example.yml` is on the site, checked by `packages/docs/test/content.test.ts`, which runs in `pnpm test`: met.
- `pnpm --filter docs build` passes: met.
- Details: the Quick start steps match the root README and the `init` and `plan` command docs (marketplace install, `.repos/`, approve, dispatcher start). The Concepts, Commands and Config pages come from SF-0030's generator.

Findings:
- nit, `packages/docs/test/content.test.ts:44-50`: the config check tests the section header and the key name separately, so a key under the wrong section would still pass. The page embeds the template verbatim, so the risk is low. Checking `section.key` against a parsed structure would be stricter.
- nit, `packages/docs/scripts/generate.mjs:42-52`: the Quick start repeats the install line already in the root README that follows it on the same page (README.md:10). Acceptable, but the two can drift apart.
