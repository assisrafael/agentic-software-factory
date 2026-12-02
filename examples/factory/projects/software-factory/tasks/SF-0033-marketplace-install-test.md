---
status: todo
repo: /root/workspace
depends_on: [SF-0032, SF-0029]
touches: [packages/sf/test/, package.json]
---

# Marketplace validation and clean-workspace install test

## Goal
A repeatable check proves the published plugin works from a clean workspace.

## Details
A script `pnpm install-test`: copies only what the marketplace would install (`packages/sf/` per the root marketplace entry) into a temp plugin folder, in an empty temp workspace runs `init`, checks `dist/*` runs with plain Node without `node_modules`, runs `dry-run` and `view.mjs json`, and checks that the sample factory and other packages are not in the copy. Also runs `claude plugin validate` when available. Wire it into CI as an extra step.

## Acceptance criteria
- `pnpm install-test` exits 0 and fails if `dist/` imports anything outside the copied folder.
- The CI workflow runs it.
