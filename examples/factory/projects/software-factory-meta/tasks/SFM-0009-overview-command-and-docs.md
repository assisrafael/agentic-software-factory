---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/88
repo: .
depends_on: [SFM-0005, SFM-0006, SFM-0007, SFM-0008]
touches: [packages/meta/src/commands/overview.ts, packages/meta/src/commands/hello.ts, packages/meta/test/, packages/meta/README.md, README.md]
started: 2026-12-03 18:07
updated: 2026-12-03 22:04
branch: task/SFM-0009-overview-command-and-docs
base_sha: d930b4c5b3f29d3614a5af6896b79f0983ad8cea
ci_state: green
review_verdict: approved
reviewed_sha: 28d95cbfaae82ca6c06b9fcb2fb3f8edc8224477
---

# Overview command and documentation

## Goal
`node packages/meta/dist/overview.mjs [--json]` summarizes the four reports with their main figures, and the package is documented.

## Details
- The overview calls the four reports' computation functions (delivery, cost, quality, review) in-process and prints the headline figures of each, with every unavailable metric and its reason carried through. A failure in one area must not hide the others.
- Remove the placeholder `hello` command from SFM-0001 and its test.
- `packages/meta/README.md`: what the package is, how to run each command from the factory folder (`node packages/meta/dist/<command>.mjs`), flags (`--json`, `--factory`, `--window-days`), what each metric means and its source, the four quality link signals with their caveats, the read-only guarantee, and what is unavailable until the plugin records more (a later project can add it).
- A line in the root `README.md` pointing to the package.

## Acceptance criteria
- Tests check the overview on the fixtures (markdown and JSON) and that one failing area leaves the other three shown.
- `node packages/meta/dist/overview.mjs` runs against `examples/factory` without writing anything (`git status` unchanged afterwards).
- README and root README updated; `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.

## Log

- 2026-12-03 18:07 dispatcher started builder in <worktree>
- 2026-12-03 18:25 builder: implemented overview, removed hello, documented; all checks pass; PR #88. Assumptions: headline = every metric per report as "section: metric"; quality reads git/gh from cwd so --factory does not affect it.
- 2026-12-03 18:11 dispatcher started reviewer for 28d95cb
- 2026-12-03 18:13 reviewer hit the usage limit (You've hit your 5-hour limit · resets 10pm (UTC)); new agents wait until 22:01 UTC
- 2026-12-03 22:01 dispatcher started reviewer for 28d95cb
- 2026-12-03 22:03 review approved (round 1), waiting for your merge
- 2026-12-03 22:03 PR https://github.com/assisrafael/agentic-software-factory/pull/88 labeled approved
- 2026-12-03 22:04 PR https://github.com/assisrafael/agentic-software-factory/pull/88 (approved) merged into main on GitHub
- 2026-12-03 22:04 done: PR merged by the dispatcher
- 2026-12-03 22:04 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 22:01) - approved

Acceptance criteria met; no must-fix.

Checks (worktree, tip 28d95cb): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build:check` pass; `pnpm test` 334 pass, 0 fail. `node packages/meta/dist/overview.mjs` (markdown, `--json`) run from `examples/factory`: all four areas shown, unavailable metrics carry their reasons, `git status` unchanged afterwards; `--window-days -1` exits 2. `hello` source, dist and test removed; no leftover references. Scope is limited to the task's `touches`.

- nit: `packages/meta/test/overview/overview.test.ts:62` the "real areas on the fixture factory" test says "none throws out" but only checks the section count and one cost figure. A failed Quality or Review area would still pass, and the Quality area reads git/gh of the cwd, so the test depends on the environment. Consider injecting only Delivery/Cost real areas, or asserting no section is the `Report` failure metric for those two.
- nit: `packages/meta/src/overview/report.ts:44` the "headline" is every metric of every section (about 40 lines), not a short selection. This is the builder's logged assumption and satisfies "main figures with unavailable reasons carried through"; fine, but the README's "headline figures" could say "all metrics" if that is the intent.
- nit: `packages/meta/README.md` the `--factory` flag does not affect the quality area (git/gh are read from the cwd). The Sources section says so for `quality`; the `overview` row does not mention it.
