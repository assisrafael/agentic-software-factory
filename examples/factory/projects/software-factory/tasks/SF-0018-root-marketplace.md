---
status: done
repo: .
depends_on: [SF-0017]
touches: [.claude-plugin/marketplace.json, README.md]
started: 2026-12-02 23:51
updated: 2026-12-02 23:56
pr: https://github.com/assisrafael/agentic-software-factory/pull/35
branch: task/SF-0018-root-marketplace
base_sha: 26eba1e874e882547307b5318e6871efc9749566
review_verdict: approved
reviewed_sha: cb31f983c77f7a301a62dd0bcd0da66a3bf3ae59
---

# Marketplace entry at the repo root

## Goal
`/plugin install sf --marketplace assisrafael/agentic-software-factory` finds the plugin from the repo root.

## Details
Add `.claude-plugin/marketplace.json` at the repo root with an entry `sf` whose source is `./packages/sf`, and nothing else reaching the install cache. Keep `packages/sf/.claude-plugin/` consistent (manifest version, description). Add the install line to the root README. Run `claude plugin validate` on both if available and record its output.

## Acceptance criteria
- `claude plugin validate .` passes (or the Log says the CLI is unavailable and the JSON was checked against the documented schema).
- The source path resolves to a folder with `.claude-plugin/plugin.json`.

## Log

- 2026-12-02 23:51 dispatcher started builder in <worktree>
- 2026-12-03 00:05 `claude plugin validate .` passes (after adding a marketplace description); `claude plugin validate packages/sf` passes with warnings (advice only: README install line). Source ./packages/sf has .claude-plugin/plugin.json.
- 2026-12-03 00:05 assumption: kept packages/sf/.claude-plugin/marketplace.json; its manifest already matches (version 0.1.0, same description)
- 2026-12-03 00:05 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/35
- 2026-12-02 23:51 dispatcher started reviewer for cb31f98
- 2026-12-02 23:51 review approved (round 1), waiting for your merge
- 2026-12-02 23:52 PR https://github.com/assisrafael/agentic-software-factory/pull/35 labeled approved
- 2026-12-02 23:56 done: PR merged
- 2026-12-02 23:56 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 23:51) - approved

- Checks: `claude plugin validate .` ends with "✔ Validation passed". Source `./packages/sf` has `.claude-plugin/plugin.json` (name sf, version 0.1.0, same description as the marketplace entry). No code changed, so tests/lint not relevant. Diff touches only `.claude-plugin/marketplace.json` and `README.md` (matches `touches`).
- nit: `packages/sf/.claude-plugin/marketplace.json` still exists with the same marketplace name `software-factory` as the root one. Two marketplaces with one name can confuse users who add both; consider removing it in a follow-up (the Log records the assumption to keep it).
- nit: README says "Claude Code 2.1.275 or later" for the `/plugin install ... --marketplace` form; not verifiable here, confirm the version.
