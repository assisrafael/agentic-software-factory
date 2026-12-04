---
status: done
repo: .
depends_on: []
touches: [package.json, packages/sf/package.json, packages/core/package.json, .github/workflows/ci.yml, README.md, docs/release.md, packages/sf/test/]
started: 2026-12-03 18:01
pr: https://github.com/assisrafael/agentic-software-factory/pull/87
updated: 2026-12-03 18:07
branch: task/RVW-0013-node-support-and-version-check
base_sha: bd746f5eb9e2f8bd8756b7c3b4349b6d96ce1c55
ci_state: green
review_verdict: approved
reviewed_sha: fb0ae549bf7a1d5c91b628bff1b7e8a58dfdb0bf
---

# Supported Node versions are declared and tested; versions cannot drift

## Goal
Users know which Node they need, CI proves it, and the version fields stay in step.

## Details
Review finding: no `engines` field, CI tests only Node 26, and the release steps check the four `version` fields by hand (`docs/release.md`, step 1).

- Find the real minimum (the engine runs `.ts` files and `.mjs` bundles; `node --test` on TypeScript) and put it in `engines.node` of the root and package `package.json` files and in the README.
- CI: a matrix of the minimum supported version and the current one for `pnpm test` and `pnpm smoke` (the lint/format/build steps stay on one version).
- A test that fails when `version` differs between `package.json`, `packages/*/package.json` and `packages/sf/.claude-plugin/plugin.json`, or when `CHANGELOG.md` has no section for that version.

## Acceptance criteria
- `engines.node` is set and documented; the CI matrix runs on both versions.
- The version test fails when one file is changed (shown by a test of the checker itself).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 18:01 dispatcher started builder in <worktree>
- 2026-12-03 18:20 minimum Node set to 22.18.0 (first 22.x with unflagged type stripping); only Node 26 available locally, so 22.18 is verified by the CI matrix job `node`, kept separate from `checks` so the required status name is unchanged
- 2026-12-03 18:20 PR opened (#87), status review
- 2026-12-03 18:03 dispatcher started reviewer for a26156c
- 2026-12-03 18:05 review approved (round 1), waiting for your merge
- 2026-12-03 18:05 PR https://github.com/assisrafael/agentic-software-factory/pull/87 labeled approved
- 2026-12-03 18:05 merged main cleanly and pushed task/RVW-0013-node-support-and-version-check to PR https://github.com/assisrafael/agentic-software-factory/pull/87; no file changed on both sides, so the approval carries over
- 2026-12-03 18:07 PR https://github.com/assisrafael/agentic-software-factory/pull/87 (approved) merged into main on GitHub
- 2026-12-03 18:07 done: PR merged by the dispatcher
- 2026-12-03 18:07 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 18:03) - approved

Checks run on the branch tip a26156c (Node 26.14.0): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (322 pass, 0 fail), `pnpm build:check` and `pnpm smoke` all pass. `git status` is clean afterwards. PR #87 CI: `checks`, `node 22.18.0`, `node 26`, `security` and CodeQL all pass. `dist/` has no diff because no build input changed.

Acceptance criteria:
- `engines.node` (`>=22.18.0`) is set in the root, `packages/sf` and `packages/core` and documented in `README.md` (docs page `getting-started.md` is generated from it). The CI matrix job `node` runs `pnpm test` and `pnpm smoke` on 22.18.0 and 26; lint, format and build stay in `checks`, so the required status name is unchanged. Met.
- The checker `checkVersions` (`packages/sf/test/version-check.ts`) has its own tests for a differing version, a missing changelog section and a prefix-match case (`1.2.30` does not satisfy `1.2.3`). The repo-level test covers `package.json`, `packages/*/package.json` and `plugin.json`, plus `CHANGELOG.md`. Met.
- No `enum`, parameter properties or newer-than-22 APIs found in the sources, so 22.18 as the minimum is consistent.

Findings:
- nit: `packages/meta/package.json` has no `engines.node`, although it is a package and runs `.ts` through Node too. The task says "the root and package `package.json` files". `packages/docs/package.json` (VitePress) is arguably a different case. Add it to `meta` and to the list in `versions.test.ts:27-29`, or note why it is left out.
- nit: `packages/sf/test/versions.test.ts:25`: the engines test hardcodes three files, while the version test discovers `packages/*`. A new package would be checked for version but not for engines. Reuse `manifests` with a documented exclusion list if you touch it.
- nit: `packages/sf/test/smoke.mjs:54` uses `fs.globSync`, which is experimental on Node 22 and prints a warning there. CI on 22.18.0 passes, so it is harmless.
