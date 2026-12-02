---
status: todo
repo: /root/workspace
depends_on: [SF-0023, SF-0024]
touches: [packages/docs/, .github/workflows/docs.yml, pnpm-workspace.yaml]
---

# Docs site scaffold and GitHub Pages deploy

## Goal
`packages/docs/` builds a small static site that a workflow publishes with GitHub Pages.

## Details
Pick a small static site generator (record the choice and why in the Log; dev dependency only, nothing in `packages/sf/`), scaffold `packages/docs/` with a home page and navigation for Getting started, Concepts, Commands, Config reference. A workflow `docs.yml` builds it and deploys to Pages on pushes to the main branch. The base path matches the repo name. Pages are generated from the READMEs and rules where possible instead of copied.

## Acceptance criteria
- `pnpm --filter docs build` produces a static site; the nav has the four sections.
- The workflow file parses and uses the official Pages actions.
