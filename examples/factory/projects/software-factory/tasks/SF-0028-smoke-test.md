---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/51
repo: .
depends_on: [SF-0026, SF-0027]
touches: [packages/sf/test/, package.json]
started: 2026-12-03 02:29
updated: 2026-12-03 02:37
branch: task/SF-0028-smoke-test
base_sha: 7eac96114973158eb5635976602c56c4b1a39d87
ci_state: green
review_verdict: approved
reviewed_sha: 71201109ba59b52d21f9eb75f534d188b68387b9
---

# Smoke test: dry-run and a pass with a fake agent on the sample factory

## Goal
One command proves the built engine works end to end against the sample factory without calling Claude.

## Details
`pnpm smoke` copies `examples/factory/` into a temp folder, with a tiny local git repo as target, runs the built `dist/dispatch.mjs dry-run`, then one `once` pass with a fake agent command (a script set through `builders.command` or equivalent that commits a file and sets the task to `review`), and checks the task moved to `doing`/`review` and the worktree is under the shared `.worktrees/`. Deterministic, no network, finishes in under a minute. Add a non-interactive way to override the agent command if none exists (an environment variable or config key), documented in the template.

## Acceptance criteria
- `pnpm smoke` exits 0 on a clean checkout after `pnpm build`, and non-zero when the dist is broken.
- No real `claude` process is started.

## Log

- 2026-12-03 02:29 dispatcher started builder in <worktree>
- 2026-12-03 02:45 builder: added `pnpm smoke` (packages/sf/test/smoke.mjs); PR opened. Assumption: `workers.claude_command` is already the agent override, so no new key/env var; documented in config template.
- 2026-12-03 02:32 dispatcher started reviewer for 7120110
- 2026-12-03 02:33 review approved (round 1), waiting for your merge
- 2026-12-03 02:33 PR https://github.com/assisrafael/agentic-software-factory/pull/51 labeled approved
- 2026-12-03 02:37 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-03 02:37 done: PR merged
- 2026-12-03 02:37 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:32) - approved

Checks, all run on tip 7120110: `pnpm smoke` exits 0 in about 2.5 s (all 8 checks ok). `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (172 pass, 0 fail) and `pnpm build:check` all exit 0. `git status` is clean afterwards.

Acceptance criteria:
- `pnpm smoke` exits 0 on a clean checkout after build: met.
- Non-zero when dist is broken: met. A copy of the script with a dist whose `dispatch.mjs` throws gives 7 FAILs and exit 1. With `dispatch.mjs` missing it gives exit 1 with "run pnpm build first".
- No real `claude` process: met. `workers.claude_command` is rewritten to the fake script and the test checks that it ran. Agent override: the existing `workers.claude_command` key serves as the override and is documented in `config.example.yml`, so no new key was needed.

Scope: five files, all on topic (the script, the `package.json` script, the config comment in the template and the sample, and the CLAUDE.md check list). No mode changes (`git diff --summary` shows only the new file as 100644).

Findings:
- nit, `packages/sf/test/smoke.mjs:100-104`: the `claude_command` rewrite is not asserted before `once` runs. If the sample's `claude_command` line is ever reworded so the regex stops matching, `once` starts the real `claude` instead of the fake one, and the failure shows only afterwards (the `fake-ran` check). Fail early by checking that the rewritten config contains `fake`, or that the replace changed the text, before calling `run('once')`.
- nit, `.github/workflows/ci.yml:46`: CI does not run `pnpm smoke`, so the smoke test only runs when someone remembers to. Adding it after `build:check` would be a natural follow-up; the task did not ask for it.
- nit, `packages/sf/README.md:13`: the checks sentence still lists only lint, format, typecheck, test and build:check. CLAUDE.md was updated but the README was not.
- nit, `packages/sf/test/smoke.mjs:131-137`: on failure the `finally` removes the temp workspace while a detached fake agent could still be running. Harmless today (the fake is quick), but the loop only waits for `review`.
- nit, `/tmp/sf-smoke-QlHFQN`: an older smoke temp folder (02:29, the builder's run, probably with `SMOKE_KEEP`) is still in `/tmp`. Not created by this review and not tracked, so I left it.
