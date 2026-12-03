---
status: todo
repo: .
depends_on: [SFM-0002, SFM-0004]
touches: [packages/meta/src/commands/quality.ts, packages/meta/src/quality/, packages/meta/test/quality/]
---

# Quality after merge report (`quality.mjs`)

## Goal
`node packages/meta/dist/quality.mjs [--json] [--window-days N]` reports, per merged PR, signs that it was not good enough, with each heuristic reported on its own.

## Details
The four link signals are decided in the plan and must stay separate; never combine them into one score:
1. **Revert:** a later commit that reverts the PR or its merge commit (revert subject or body naming the PR number or commit).
2. **Shared files:** a later PR that touches at least one of the same files within the window. Default 14 days, `--window-days` changes it, and the report states the window used.
3. **Fix wording:** a later PR or commit whose title or body has fix or regression wording and names the earlier PR number or task id.
4. **Red CI on `main`:** the first CI run(s) on `main` after the merge failed.

- For each signal: its count, the share of merged PRs, the list of PRs it flags, and a short false-positive caveat in a note (for example, shared files also catches normal follow-up work). Also expose the per-PR flags so the review-quality report can reuse them (export a function, no CLI needed for that).
- Source: the git/gh readers of SFM-0004 and the format of SFM-0002. If `gh` is unavailable, signals 1 to 3 that need only git still run, and signal 4 is reported unavailable with the reason.
- Exclude PRs younger than the window from the shared-files rate or state how they are treated.

## Acceptance criteria
- Tests on the git fixtures cover each signal separately (a PR flagged by one signal only is counted only there), the window flag, and the unavailable CI path.
- The markdown report shows the window, each signal's count and caveat; `--json` carries the same.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.
