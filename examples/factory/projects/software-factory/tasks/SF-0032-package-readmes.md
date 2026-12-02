---
status: todo
repo: /root/workspace
depends_on: [SF-0031]
touches: [README.md, packages/sf/README.md, packages/core/README.md, packages/docs/README.md]
---

# Package READMEs and root README

## Goal
The repo and each package explain themselves to a stranger.

## Details
Root README: what the factory is, install line, a short quick start, repo layout, link to the docs site, license. `packages/core/README.md`: purpose and API overview, noting it is internal and bundled. `packages/docs/README.md`: how to run the site. `packages/sf/README.md` keeps being the rules file the agents read: do not turn it into marketing, only fix paths and links that changed.

## Acceptance criteria
- Every relative link in the READMEs resolves.
- The root README's install command matches the marketplace entry.
