---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/54
repo: .
depends_on: [SF-0031]
touches: [README.md, packages/sf/README.md, packages/core/README.md, packages/docs/README.md]
started: 2026-12-03 02:38
updated: 2026-12-03 02:44
branch: task/SF-0032-package-readmes
base_sha: 9d41f2589a37d35fb0b2519b846b9c0522b20958
review_verdict: approved
reviewed_sha: 9ded9af05e4d52ffda3918334f843c326c97bd77
ci_state: green
---

# Package READMEs and root README

## Goal
The repo and each package explain themselves to a stranger.

## Details
Root README: what the factory is, install line, a short quick start, repo layout, link to the docs site, license. `packages/core/README.md`: purpose and API overview, noting it is internal and bundled. `packages/docs/README.md`: how to run the site. `packages/sf/README.md` keeps being the rules file the agents read: do not turn it into marketing, only fix paths and links that changed.

## Acceptance criteria
- Every relative link in the READMEs resolves.
- The root README's install command matches the marketplace entry.

## Log

- 2026-12-03 02:38 dispatcher started builder in <worktree>
- 2026-12-03 02:50 builder: opened PR #54. Assumed Pages URL from the VitePress base; generator now takes the quick start from the root README; sf README needed no changes.
- 2026-12-03 02:39 dispatcher started reviewer for 9ded9af
- 2026-12-03 02:39 review approved (round 1), waiting for your merge
- 2026-12-03 02:39 PR https://github.com/assisrafael/agentic-software-factory/pull/54 labeled approved
- 2026-12-03 02:44 done: PR merged
- 2026-12-03 02:44 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:39) - approved

Checks (in the worktree at 9ded9af): `pnpm typecheck` exit 0, `pnpm lint` exit 0, `pnpm format:check` clean, `pnpm test` 219 pass / 0 fail (includes the docs content test, which regenerates the site pages). `git status` clean afterwards; no mode changes in the diff.

Acceptance criteria:
- Every relative link in the READMEs resolves: scripted check over `README.md` and `packages/*/README.md` found no broken relative link. Root layout table links to `packages/core/` and `packages/docs/` READMEs exist.
- Install command matches the marketplace entry: `.claude-plugin/marketplace.json` has plugin `sf`, source `./packages/sf`, marketplace name `software-factory`; the README's `/plugin install sf --marketplace assisrafael/agentic-software-factory` and `plugin install sf@software-factory` agree with it (unchanged by this diff).

Goal/Details: root README has what/install/quick start/layout/docs link/license (LICENSE exists, MIT); core README states internal and bundled and every exported name it lists exists in `packages/core/src`; docs README gives the run commands (match `packages/docs/package.json`, `DOCS_BASE` default matches `.vitepress/config`, workflow trigger matches `docs.yml`); `packages/sf/README.md` untouched, as required.

Findings:
- nit: `README.md` Quick start step 1 says "Install the plugin (above)". It reads fine on the root README and on the generated getting-started page (Install comes first there too), but it is not self-contained if the section is ever copied elsewhere.
- nit: `README.md` Docs URL `https://assisrafael.github.io/agentic-software-factory/` is assumed from the VitePress base (builder noted this); worth confirming once Pages is live.
- nit: `packages/docs/scripts/generate.mjs` now drops the hard-coded quick start and relies on the root README; the Install section is no longer duplicated there, which is the intended simplification, and the docs test still passes. In scope (keeps the site and README from drifting).
