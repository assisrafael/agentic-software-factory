---
status: todo
repo: /root/workspace
depends_on: [SF-0033]
touches: [package.json, packages/sf/.claude-plugin/plugin.json, packages/sf/package.json, CHANGELOG.md]
---

# Prepare release v0.1.0

## Goal
Everything needed for `v0.1.0` is in the repo; only the tag and the GitHub release remain.

## Details
Set the version to `0.1.0` consistently (plugin manifest, packages), write `CHANGELOG.md` with the first release's contents and a `docs/release.md` (or section in the contributor docs) with the exact steps: confirm CI is green, `pnpm build` leaves no diff, tag `v0.1.0`, create the GitHub release. Builders never push or tag: do not create the tag or the release; leave them to a human and say so in the Result. Check the goal's list (install from marketplace, sidebar mod included, init, end-to-end project, docs site, green CI, improvement project in the sample factory) and report each as met or not in the Result.

## Acceptance criteria
- `grep -rn '0.1.0'` shows matching versions in the manifest and both packages.
- `CHANGELOG.md` and the release steps exist; the Result lists each goal criterion.
