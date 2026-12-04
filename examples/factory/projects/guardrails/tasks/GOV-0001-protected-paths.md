---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/merge.ts, packages/sf/src/view.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:02
updated: 2026-12-03 23:07
branch: task/GOV-0001-protected-paths
base_sha: 3ab8efb65548abd1304f14254c7d8ee3265e67a5
pr: https://github.com/assisrafael/agentic-software-factory/pull/93
ci_state: green
review_verdict: approved
reviewed_sha: 43843090ef7e7ccddaf8ad187aca01090388e6ce
rework_round: 1
rework_reason: review
---

# Changes to protected paths are never auto-merged

## Goal
Gap 3 of docs/GUARDRAILS.md: a PR that touches the CI config, the dependency files or the engine itself needs a person to merge it.

## Details
Add `merge.protected_paths` (globs; default `.github/**`, `.githooks/**`, `package.json`, `pnpm-lock.yaml`, `**/CODEOWNERS`, `.oxlintrc.json`) to `config.yml`, `config.example.yml` and the core defaults; a project or task may extend it with `protected_paths:`.

- Use the files the PR changes (from the PR signals pass's data or `git diff --name-only base...branch`, ignoring generated files).
- A PR that touches a protected path is not merged by the dispatcher even in `merge.mode: auto`: it stays `review` and approved, gets the label `needs-human-merge` (config `merge.pr_label_human`), and appears under NEEDS YOU with the matching files. When the person merges it the task closes as today.
- Document it in the README and update docs/GUARDRAILS.md.

## Acceptance criteria
- Tests: a PR touching `package.json` is not landed and is labeled and listed; a PR touching only source is landed; a custom list is honored.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 22:55 dispatcher started builder in <worktree>
- 2026-12-03 22:58 assumption: Files checked come from git diff base...branch minus generated files; matches stored in a human_merge task field read by the sidebar; check runs only in merge.mode auto
- 2026-12-03 23:00 dispatcher started reviewer for 4f58090
- 2026-12-03 23:02 Checks run in the worktree: pnpm lint, format:check, typecheck, test (379 pass), build:check and smoke all pass; dist/ is current; git status clean. The logic in merge.ts, view.ts and the tests is fine; the one blocker is the config.example.yml list format that the loader cannot read.
- 2026-12-03 23:02 Correction to the nit on examples/factory/config.yml: the shell dropped the key names from its text. It should read: config.yml has neither merge.protected_paths nor merge.pr_label_human (the defaults apply).
- 2026-12-03 23:02 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 23:02 dispatcher started builder in <worktree>
- 2026-12-03 23:04 assumption: Left the optional merge.ts fallback and label-description nits untouched: packages/sf/src is human-only; the examples/factory/config.yml nit is dispatcher-owned.
- 2026-12-03 23:06 dispatcher started reviewer for 4384309
- 2026-12-03 23:07 Round 2: lint, format:check, typecheck, test (380 pass), build:check and smoke all pass; git status clean. The round-1 must-fix is fixed: config.example.yml now uses a flow list and a new core test loads it through loadConfig and expects the default list. Remaining round-1 nits (label description in setApprovedLabel, factory config.yml lacking the new keys) are non-blocking.
- 2026-12-03 23:07 review approved (round 2), waiting for your merge
- 2026-12-03 23:07 PR https://github.com/assisrafael/agentic-software-factory/pull/93 labeled approved
- 2026-12-03 23:07 PR https://github.com/assisrafael/agentic-software-factory/pull/93 (approved) merged into main on GitHub
- 2026-12-03 23:07 done: PR merged by the dispatcher
- 2026-12-03 23:07 removed worktree <worktree>

## Result

Rework round 1: config.example.yml now writes merge.protected_paths as a flow list the loader parses (it loaded as null before, which silently turned protection off). Added a test that runs loadConfig on config.example.yml and expects the default list. Full test suite passes (380), lint and format clean. Nits not done.

## Review

### Round 1 (2026-12-03 23:02) - reviewer run a2a9cac9

- **must-fix** `packages/sf/config.example.yml:80` `merge.protected_paths` is written as a YAML block list in config.example.yml, but the config loader (packages/core/src/config/load.ts) only parses one `key: value` per line and flow lists (`[a, b]`). The `- .github/**` lines do not match its key regex and are skipped, and `protected_paths:` with an empty value becomes null, replacing the default. protectedHits then does `cfg.merge.protected_paths ?? []`, so protection is silently OFF for anyone who copies the example. Verified: `loadConfig('packages/sf/config.example.yml').merge.protected_paths` -> `null` (an inline `[src/**, package.json]` -> array, `[]` -> `[]`). Fix: write the example as a flow list (`protected_paths: ['.github/**', '.githooks/**', 'package.json', 'pnpm-lock.yaml', '**/CODEOWNERS', '.oxlintrc.json']`, quoting any entry starting with `*`), and consider falling back to the defaults in code when the loaded value is not an array. Add a test that goes through `loadConfig` on config.example.yml (the current tests pass DEFAULTS directly, so they miss this).

- **nit** `examples/factory/config.yml` The task Details say to add to as well as config.example.yml and the core defaults; examples/factory/config.yml has neither it nor . Defaults apply, so behavior is fine, but the factory's own config does not show the new keys. (That file may be dispatcher-owned, so this is only a nit.)

- **nit** `packages/sf/src/merge.ts:508` holdForHuman labels the PR through setApprovedLabel, which creates a missing label with the description 'Approved by the factory reviewer' and green colour. For needs-human-merge that description is misleading. Consider a label-creation description parameter.

**Verdict: changes_requested** (4f58090)

### Round 2 (2026-12-03 23:07) - reviewer run 1e04c250

**Verdict: approved** (4384309)
