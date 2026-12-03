---
status: done
repo: .
depends_on: [SF-0033]
touches: [package.json, packages/sf/.claude-plugin/plugin.json, packages/sf/package.json, CHANGELOG.md]
started: 2026-12-03 02:54
updated: 2026-12-03 02:58
pr: https://github.com/assisrafael/agentic-software-factory/pull/56
branch: task/SF-0034-release-v0-1-0
base_sha: 999faa6ebb051a1bc267b20e6ae5ba818d8e3a66
ci_state: green
review_verdict: approved
reviewed_sha: e3ee0ce9c33e102fd65ccf0da002e3519910f003
rework_round: 1
rework_reason: review
---

# Prepare release v0.1.0

## Goal
Everything needed for `v0.1.0` is in the repo; only the tag and the GitHub release remain.

## Details
Set the version to `0.1.0` consistently (plugin manifest, packages), write `CHANGELOG.md` with the first release's contents and a `docs/release.md` (or section in the contributor docs) with the exact steps: confirm CI is green, `pnpm build` leaves no diff, tag `v0.1.0`, create the GitHub release. Builders never push or tag: do not create the tag or the release; leave them to a human and say so in the Result. Check the goal's list (install from marketplace, sidebar mod included, init, end-to-end project, docs site, green CI, improvement project in the sample factory) and report each as met or not in the Result.

## Acceptance criteria
- `grep -rn '0.1.0'` shows matching versions in the manifest and both packages.
- `CHANGELOG.md` and the release steps exist; the Result lists each goal criterion.

## Log

- 2026-12-03 02:51 dispatcher started builder in <worktree>
- 2026-12-03 03:00 builder: versions set to 0.1.0, CHANGELOG.md and docs/release.md added, all checks pass; PR #56 opened
- 2026-12-03 02:54 dispatcher started reviewer for 92bd8e6
- 2026-12-03 02:54 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 02:54 dispatcher started builder in <worktree>

- 2026-12-03 03:10 builder: rework round 1: release-notes command fixed (keeps last changelog line), step 2 says it is a commit; pushed
- 2026-12-03 02:55 dispatcher started reviewer for e3ee0ce
- 2026-12-03 02:55 review approved (round 2), waiting for your merge
- 2026-12-03 02:55 PR https://github.com/assisrafael/agentic-software-factory/pull/56 labeled approved
- 2026-12-03 02:58 done: PR merged
- 2026-12-03 02:58 removed worktree <worktree>

## Result
PR #56: all versions are `0.1.0` (root, core, docs, sf, plugin manifest); `CHANGELOG.md` and `docs/release.md` (exact release steps) added. **Tag `v0.1.0` and the GitHub release are not created: a human must do them** (steps in `docs/release.md`).

Goal criteria:
- Install from marketplace: met (root marketplace entry, `install-test` and `claude plugin validate` in CI).
- Sidebar mod included: met (ships in `packages/sf/hooks/`, covered by install-test copy).
- `/sf:factory:init`: met (command and engine subcommand; install-test runs `init`).
- End-to-end project: partly verified by `pnpm smoke` (fake agent); a real run from a clean machine was not exercised here.
- Docs site: built and workflow exists, **not met yet**: the Docs workflow fails on main because GitHub Pages is not enabled (Settings > Pages > Source: GitHub Actions).
- Green CI: CI workflow green on main; Docs workflow red until Pages is enabled.
- Improvement project in the sample factory: met (`examples/factory/projects/software-factory`).

## Review

### Round 1 (2026-12-03 02:54) - changes_requested
Checks run in the worktree, all pass: `pnpm typecheck`, `lint`, `format:check`, `test` (219 pass, 0 fail), `build:check` (no diff), `smoke` ("smoke test passed"), `install-test` ("install test passed"). Versions are `0.1.0` in the manifest, root and all three packages; `CHANGELOG.md` and `docs/release.md` exist; no tag or release was created; the Result lists each goal criterion.

- **must-fix** `docs/release.md:17`: the release-notes command drops the last changelog line. `sed -n '/^## 0.1.0/,/^## /p' CHANGELOG.md | sed '$d'` assumes a following `## ` heading ends the range; for 0.1.0, the only section, the range runs to end of file and `sed '$d'` deletes the final real line. Running it prints notes ending at "- `examples/factory`: neutral sample factory..." and the "- CI: type check, lint, format, tests, ..." bullet is missing. The documented steps must work for the very release they describe. Fix: use something that only strips a trailing heading line, e.g. `awk '/^## /{if(f)exit; f=1; next} f' CHANGELOG.md`, or `sed -n '/^## 0.1.0/,/^## /{/^## /!p}'`.
- nit `docs/release.md`: not linked from the docs site or README (docs site is generated from READMEs); consider a pointer from the contributor docs so the steps are discoverable.
- nit `CHANGELOG.md:3`: "(unreleased until tagged)" is removed by step 2 of the release steps, which is a manual edit after the PR merges (a commit to main). Fine, but the step should say it is a commit.

### Round 2 (2026-12-03 02:55) - approved
Checks run in the worktree at e3ee0ce, all pass: `pnpm typecheck`, `lint`, `format:check`, `test` (219 pass, 0 fail), `build:check` (no diff), `smoke` ("smoke test passed"), `install-test` ("install test passed"). `git status` clean, no mode changes.

- Round 1 must-fix resolved: the notes command in `docs/release.md:17` (`sed -n '/^## 0.1.0/,/^## /{/^## /!p}'`) now prints the whole 0.1.0 section, ending with the "CI: ..." bullet.
- Round 1 nit resolved: step 2 says the "(unreleased until tagged)" removal is a commit to main.
- Acceptance: versions are `0.1.0` in the plugin manifest (already so at base), root and the three packages; `CHANGELOG.md` and `docs/release.md` exist; no tag or release created; the Result says a human must do them and lists each goal criterion (Pages and real end-to-end run reported as not met or only partly met).
- nit `docs/release.md`: still not linked from the READMEs or docs site, so it is easy to miss. Optional.
- nit `docs/release.md:17`: `<(...)` process substitution needs bash/zsh; `sed ... > notes.md` and `--notes-file notes.md` would be shell-agnostic. Optional.
