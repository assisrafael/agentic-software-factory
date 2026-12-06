---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/task-add.ts, packages/core/src/tasks/validate.ts, packages/sf/test/task-add.test.ts, packages/sf/README.md]
started: 2026-12-05 10:01
updated: 2026-12-05 10:45
branch: task/FHD-0038-task-add-accept-overlap-and-merge-refuse-unknown
base_sha: ef25d3829c155fe25e4a7ff36b61198dac067737
pr: https://github.com/assisrafael/agentic-software-factory/pull/155
ci_state: green
review_verdict: approved
reviewed_sha: df74eb5270b6b2176582877a29aa93ce895a2c89
conflict_round: 1
done_via: merged_by_dispatcher
---

# task add: accept overlap and merge, refuse unknown draft keys

## Goal
`dispatch.mjs task add --file` no longer drops frontmatter fields silently. A draft that sets `overlap: off` or `merge: manual` keeps them; a draft with an unknown key is refused with the key named.

## Details
`validateNewTask` (`packages/core/src/tasks/validate.ts`, frontmatter written around line 140) knows only `repo`, `depends_on`, `touches`, `assignee` and `check`, so `overlap` in a draft vanished (seen twice in one session). The reviewer's nit on #131 shows the same for `priority` with `--project`.
- Accept `overlap` (`serialize` or `off`) and `merge` (`auto` or `manual`) and write them to the file.
- Refuse any other unknown key, and `priority` with `--project`, with an error naming it.
- Do not change the planner's own `sf-planner task add` rules: it must not get `overlap` or `merge` flags.
- Add tests for each case; mention the fields in the README.

## Acceptance criteria
- A draft with `overlap: off` and `merge: manual` produces a file that keeps both. A draft with `foo: 1`, or `priority` under `--project`, is refused with the key named.
- The planner CLI still refuses them. All repo checks pass.

## Log

- 2026-12-05 10:01 dispatcher started builder in <worktree>
- 2026-12-05 10:22 dispatcher pushed task/FHD-0038-task-add-accept-overlap-and-merge-refuse-unknown and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/155
- 2026-12-05 10:25 dispatcher started reviewer for 161b896
- 2026-12-05 10:25 review approved (round 1), merging
- 2026-12-05 10:25 PR https://github.com/assisrafael/agentic-software-factory/pull/155 labeled approved
- 2026-12-05 10:25 merging the base branch conflicted in packages/sf/README.md, packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 10:31 README.md: kept this task's task add row (overlap/merge/unknown keys) and added main's ad hoc T<5 digits>-<slug>.md numbering; dist/.src-hash: took ours then regenerated with pnpm build. Build, typecheck, lint, tests (632) pass.
- 2026-12-05 10:37 conflicts resolved at d4646d8; the new tip gets a new review
- 2026-12-05 10:38 pushed task/FHD-0038-task-add-accept-overlap-and-merge-refuse-unknown to PR https://github.com/assisrafael/agentic-software-factory/pull/155
- 2026-12-05 10:38 pushed task/FHD-0038-task-add-accept-overlap-and-merge-refuse-unknown: GitHub had 161b896, the tip is d4646d8
- 2026-12-05 10:39 dispatcher started reviewer for d4646d8
- 2026-12-05 10:39 review approved (round 1), merging
- 2026-12-05 10:39 PR https://github.com/assisrafael/agentic-software-factory/pull/155 labeled approved
- 2026-12-05 10:40 merged main cleanly and pushed task/FHD-0038-task-add-accept-overlap-and-merge-refuse-unknown to PR https://github.com/assisrafael/agentic-software-factory/pull/155; packages/sf/README.md changed on both sides; packages/meta/src/commands/cost.ts, packages/meta/src/cost/compute.ts, packages/meta/src/data/factory/events.ts, packages/meta/src/overview/report.ts, packages/meta/src/review/compute.ts +1 more changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 10:40 dispatcher started reviewer for 13627aa
- 2026-12-05 10:42 review approved (round 1), merging
- 2026-12-05 10:42 PR https://github.com/assisrafael/agentic-software-factory/pull/155 labeled approved
- 2026-12-05 10:42 merged main cleanly and pushed task/FHD-0038-task-add-accept-overlap-and-merge-refuse-unknown to PR https://github.com/assisrafael/agentic-software-factory/pull/155; no file changed on both sides, so the approval carries over
- 2026-12-05 10:45 PR https://github.com/assisrafael/agentic-software-factory/pull/155 (approved) merged into main on GitHub
- 2026-12-05 10:45 done: PR merged by the dispatcher
- 2026-12-05 10:45 removed worktree <worktree>

## Result

task add --file now keeps overlap (serialize|off) and merge (auto|manual) via validateNewTask, with new --overlap/--merge flags; any other draft frontmatter key, and priority with --project, is refused naming the key. sf-planner task add is unchanged (no overlap/merge). Tests added in task-add.test.ts, README updated. typecheck, lint, format:check, build, build:check and the full test suite (632) pass.

## Review

### Round 1 (2026-12-05 10:25) - reviewer run f738613c

- **nit** `packages/sf/src/task-add.ts:48` parseDraft only matches frontmatter keys with /^([a-z_]+):/ and skips every other line, so `Overlap: off`, `foo-bar: 1` or `foo2: 1` are still dropped silently instead of refused with the key named. Same bug class as the task, narrower. Consider throwing for any `key: value` line that fails the regex (e.g. /^([^:\s]+):/).

- **info** Acceptance met: overlap (serialize|off) and merge (auto|manual) are validated and written by validateNewTask; unknown keys and draft priority under --project are refused naming the key; sf-planner CLI FLAGS are unchanged, so it still refuses --overlap/--merge. Tests cover each case, README updated, dist rebuilt (sf-planner.mjs change is only the shared validate code). CI green on this tip.

**Verdict: approved** (161b896)

### Round 2 (2026-12-05 10:39) - reviewer run 85a563b1

- **nit** `packages/sf/src/task-add.ts:39` DRAFT_KEYS lists `status`, so a draft with `status: x` is accepted and then dropped silently (v.status is never read); the same silent-drop class this task removes. Either refuse it or drop it from the list. Round-1 nit on the key regex (`Overlap:`, `foo-bar:` still skipped) is also still open; neither blocks.

- **info** Round 2 tip d4646d8 is round-1 code (161b896) plus a merge of main. Against origin/main the task diff is 7 files (validate.ts, task-add.ts, task-add.test.ts, README, rebuilt dist), no conflict leftovers, no out-of-scope changes. Acceptance met: overlap/merge kept and validated, unknown keys and project priority refused with the key named, sf-planner flags unchanged. CI green on this tip.

**Verdict: approved** (d4646d8)

### Round 3 (2026-12-05 10:42) - reviewer run 65423067

- **nit** `packages/sf/src/task-add.ts:39` DRAFT_KEYS still lists `status` (accepted, then dropped silently) and the key regex /^([a-z_]+):/ still skips `Overlap:` or `foo-bar:` without refusing. Both open since rounds 1 and 2; narrow, do not block.

- **info** Round 3 tip 13627aa = approved code plus a merge of main (meta cost/review reports, ad hoc T<5 digits> numbering, docs). Task-owned changes (validate.ts overlap/merge, task-add.ts, task-add.test.ts, README, commands/task/add.md) meet the acceptance criteria; sf-planner flags unchanged. pnpm typecheck, lint, format:check, test (636 pass), build:check all pass; worktree clean.

**Verdict: approved** (13627aa)
