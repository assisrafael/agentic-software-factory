---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0003, NOTE-0004]
touches: [package.json, package-lock.json]
started: 2026-12-02 02:03
updated: 2026-12-02 02:39
pr: https://github.com/assisrafael/notes-app/pull/7
branch: task/NOTE-0019-search-index
worktree: /root/workspace/.worktrees/NOTE-0019-search-index
base_sha: f9d018dc739dacc9661cc5ee3973020d54831823
review_verdict: approved
reviewed_sha: 3bf3219d3b6c16a40261970fb0d103f834d8673a
---

# Search index module (MiniSearch)

## Goal
A tested module builds and queries a ranked full-text index of notes.

## Details
src/lib/search/index.ts wrapping MiniSearch: build from a list of notes, add, update and remove a note, and `search(query)` returning ranked note ids. Index title, body and tags (title boosted), with fuzzy and prefix matching. Pure module, no UI.

## Acceptance criteria
- Unit tests cover ranking (title match above body match), tag matches, prefix and fuzzy matches, and add/update/remove.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:03 dispatcher started builder in /root/workspace/.worktrees/NOTE-0019-search-index
- 2026-12-02 02:10 assumption: update = add-or-replace, remove ignores unknown ids, blank query returns no results
- 2026-12-02 02:10 PR opened: https://github.com/assisrafael/notes-app/pull/7; tests, typecheck, lint pass
- 2026-12-02 02:33 dispatcher started reviewer for 6dff206
- 2026-12-02 02:38 review approved (round 1), waiting for your merge
- 2026-12-02 02:39 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 02:39 PR https://github.com/assisrafael/notes-app/pull/7 labeled approved and merged into main on GitHub
- 2026-12-02 02:39 done: PR merged by the dispatcher
- 2026-12-02 02:39 removed worktree /root/workspace/.worktrees/NOTE-0019-search-index

## Result
Added src/lib/search/index.ts (SearchIndex, buildIndex) with tests; minisearch dependency added.

### Round 1 (2026-12-02 02:33) - approved
- Acceptance criteria met: `src/lib/search/index.ts` wraps MiniSearch (build, add, update, remove, `search`), indexes title/body/tags with title boosted, fuzzy and prefix on. Tests cover title-over-body ranking, tags, prefix, fuzzy and add/update/remove.
- Checks: `npm test` 21/21 pass; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean.
- Scope: only the module, its test, and the `minisearch` dependency in package.json and package-lock.json (matches `touches`).
- nit: `src/lib/search/index.ts:8` the `extractField` cast via `unknown` is slightly ugly. Passing tags pre-joined in `toDoc` would avoid it. Not blocking.
- nit: `src/lib/search/index.ts:38` `add` calls `remove` then `mini.add`. MiniSearch's `discard` is lazy-vacuuming, so heavy update workloads may want `replace`. Not blocking.
