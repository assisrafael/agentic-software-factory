---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0005]
touches: [packages/sf/src/selfupdate.ts, packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 00:33
updated: 2026-12-05 00:44
branch: task/FHD-0026-self-update-without-drain-skip-the-rebuild-when
base_sha: 2f365196299d508749bfda4b457ad3bfe9ba388b
pr: https://github.com/assisrafael/agentic-software-factory/pull/142
ci_seen: f58053f3a1e276b36663089935d15c07c2d78555
ci_state: green
review_verdict: approved
reviewed_sha: f58053f3a1e276b36663089935d15c07c2d78555
done_via: merged_by_dispatcher
---

# Self-update without drain; skip the rebuild when dist matches (E6)

## Goal
A self-update restarts at once when running agents are compatible, and does not rebuild `dist/` that already matches. Finding E6.

## Details
35 self-update restarts in 3 days; the drain wait added up to 79 min of "no new agents, waiting for N running agent(s)", although `commands/dispatcher/restart.md:12` states running agents keep going and are picked up again. Restart immediately when the agent record format is unchanged (add a record format version stamp to records) and drain only on a declared incompatible change. Skip `pnpm build` when the `dist/` hash already matches the sources: there were 35 rebuilds right after merges that shipped a fresh `dist/` (`selfupdate.ts` `srcNewer` is mtime-based, and git checkout times make it true); decide by content hash. Update README "Self-restart".

## Acceptance criteria
- Tests: unchanged record format restarts with agents running; incompatible stamp drains; matching hash skips the build, mismatch builds.
- README updated. All repo checks pass.

## Log

- 2026-12-05 00:33 dispatcher started builder in <worktree>
- 2026-12-05 00:41 decision: Compatibility is a record format stamp: records carry format (RECORD_FORMAT in selfupdate.ts); plugin.json recordFormat (default 1) declares the new code's; differing values drain, otherwise restart at once. Build skip uses dist/.src-hash (sha1 of src/*.ts + build.mjs written by build.mjs), mtime fallback when absent.
- 2026-12-05 00:41 dispatcher pushed task/FHD-0026-self-update-without-drain-skip-the-rebuild-when and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/142
- 2026-12-05 00:43 dispatcher started reviewer for f58053f
- 2026-12-05 00:44 Acceptance met: tests for unchanged format restarting with agents, incompatible format draining, matching hash skipping the build, mismatch building; README Self-restart updated; dist/ rebuilt with .src-hash. CI green on tip per prompt; not re-run. Diff stays within touched files (dispatch.ts/lib.ts unchanged).
- 2026-12-05 00:44 review approved (round 1), merging
- 2026-12-05 00:44 PR https://github.com/assisrafael/agentic-software-factory/pull/142 labeled approved
- 2026-12-05 00:44 PR https://github.com/assisrafael/agentic-software-factory/pull/142 (approved) merged into main on GitHub
- 2026-12-05 00:44 done: PR merged by the dispatcher
- 2026-12-05 00:44 removed worktree <worktree>

## Result

Self-update now restarts immediately with agents running unless plugin.json recordFormat differs from the running code's (then it drains). Agent records are stamped format. pnpm build writes dist/.src-hash; srcNewer compares content hash (mtime only as fallback), so fresh dist skips the build. Tests added for: same format restarts with agents, incompatible drains, matching hash skips build, mismatch builds, stamp consistency with build.mjs. README Self-restart updated. typecheck, lint, format:check, test, build:check, smoke, install-test pass.

## Review

### Round 1 (2026-12-05 00:44) - reviewer run 731b863c

- **nit** `packages/sf/src/selfupdate.ts:20` Two sources of truth for the record format: RECORD_FORMAT (stamped on records) and plugin.json recordFormat (the only value the drain decision compares). The stamp is written but never read, and nothing checks the two agree, so a bump of one without the other silently gives no drain (or a pointless one). The README tells the maintainer to bump both by hand; a small test asserting RECORD_FORMAT equals readSnapshot(plugin root).recordFormat would close the gap.

- **nit** `packages/sf/src/lib.ts:36` AgentRecord does not declare the new 'format' field (it only passes through the index signature). Adding 'format?: number' would document it.

- **nit** `packages/sf/build.mjs:36` The source-hash algorithm is duplicated in build.mjs and sourcesHash() (selfupdate.ts), and the guard test skips silently when dist/.src-hash is absent. It is covered while dist/ is committed, and the duplication is needed because build.mjs cannot import the .ts source. Acceptable, noted only.

**Verdict: approved** (f58053f)
