---
status: done
repo: .
depends_on: [SF-0049, SF-0028, SF-0013]
touches: [.github/workflows/, package.json]
started: 2026-12-03 02:38
updated: 2026-12-03 02:43
pr: https://github.com/assisrafael/agentic-software-factory/pull/53
branch: task/SF-0029-github-actions-ci
base_sha: 9d41f2589a37d35fb0b2519b846b9c0522b20958
ci_state: green
review_verdict: approved
reviewed_sha: c5d2d7501892a6fe617c97f4d674667a7ce77bdc
---

# CI: extend with plugin validation and the smoke test

## Goal
The CI workflow from SF-0049 also runs the plugin validation and the sample-factory smoke test.

## Details
Extend `.github/workflows/ci.yml` (created by SF-0049, which already runs lint, format check, typecheck, tests and the dist check) with two more steps: `claude plugin validate` on the marketplace and the plugin when the CLI is installable in CI (document it if not), and `pnpm smoke`. Run the same commands locally to confirm.

## Acceptance criteria
- Every step passes locally; the workflow file parses (`actionlint` if available).
- The workflow lists the validation and the smoke test as separate steps, after SF-0049's five.

## Log

- 2026-12-03 02:38 dispatcher started builder in <worktree>
- 2026-12-03 02:50 PR #53 opened: added validate (root + packages/sf, CLI from npm) and smoke steps; actionlint not available locally
- 2026-12-03 02:39 dispatcher started reviewer for c5d2d75
- 2026-12-03 02:40 review approved (round 1), waiting for your merge
- 2026-12-03 02:40 PR https://github.com/assisrafael/agentic-software-factory/pull/53 labeled approved
- 2026-12-03 02:43 done: PR merged
- 2026-12-03 02:43 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:39) - approved

Diff is one file (`.github/workflows/ci.yml`, +11), in scope. The new steps come after SF-0049's five and are separate steps (validation, then smoke), as required.

Checks run in the worktree, all passed: `pnpm lint` (exit 0), `pnpm format:check` (all files correct), `pnpm typecheck` (exit 0), `pnpm test` (219 pass, 0 fail), `pnpm build:check` (exit 0, no dist diff), `pnpm smoke` ("smoke test passed"), `claude plugin validate .` ("Validation passed"), `claude plugin validate packages/sf` ("Validation passed with warnings": README has no install line; advice only). `actionlint` is not installed, so the workflow was not linted; the YAML is simple and matches the existing steps. `git status` is clean after the checks.

- nit: `.github/workflows/ci.yml:49-54`: `npm install --global @anthropic-ai/claude-code` is unpinned, so a new CLI release could change validation results and turn CI red with no repo change. Consider pinning a version. Optionally split the install into its own step so a failed install is not read as a failed validation.
- nit: `.github/workflows/ci.yml:51`: the comment says validation "needs no login". Local runs confirm it, but they were done on a machine with the CLI already configured, so this is unverified on a clean runner. The first CI run on the PR will show it.
- nit: the task Details say to "document it if not" installable; it is installable, so nothing to document. Fine.
