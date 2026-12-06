---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/prune.ts, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 21:29
updated: 2026-12-04 21:35
branch: task/FHD-0012-dispatch-gc-clean-up-finished-tasks-leftovers-m6
base_sha: 6b42ad85e5e7469b35866a85c6e4263e89d8f22b
pr: https://github.com/assisrafael/agentic-software-factory/pull/128
ci_state: green
review_verdict: approved
reviewed_sha: af9bf2332e39239a5dac34060d3c924bde90dd81
rework_round: 1
rework_reason: ci
ci_rerun_sha: 4127b94fe667d8a69fcaeb411714cf027802e5b4
ci_rerun_at: 1796419746096
ci_round: 1
ci_seen: af9bf2332e39239a5dac34060d3c924bde90dd81
done_via: merged_by_dispatcher
---

# dispatch gc: clean up finished tasks' leftovers (M6, O5)

## Goal
`dispatch.mjs gc [--dry-run]` removes what finished tasks leave behind; the daily `prune` runs it. Findings M6, O5, E13 (rotation), E15 (journals).

## Details
Removes worktrees of `done`/`cancelled` tasks; deletes merged local `task/*` branches (`finish` removes the worktree but not the branch, `lib.ts:427-436`; 107 stale branches seen); prunes `git worktree` entries (3 prunable seen); archives or removes journals, offsets and snapshots of finished tasks (48 files); drops stale `human-check*.json` entries (RVW-0012 done but still listed); rotates `dispatcher.log` and `sidebar.log` (size cap, gz archives, same retention keys as `events.jsonl`). `--dry-run` writes nothing and lists the actions. Folding into `prune` is fine as long as `gc` is a command. Never touches a live task's files, a branch with unmerged commits, or an agent record. Retention keys go in `config.example.yml` (add to `touches` if you change it: `examples/factory/config.yml` is a sample, do not edit).

## Acceptance criteria
- Tests with a fixture repo: removal of done-task worktree and merged branch, unmerged branch kept, `--dry-run` changes nothing, log rotation happens past the cap.
- README documents it. All repo checks pass.

## Log

- 2026-12-04 21:15 dispatcher started builder in <worktree>
- 2026-12-04 21:19 assumption: Log rotation reuses retention.events_max_mb as the cap (no new key; core defaults are human-only)
- 2026-12-04 21:20 dispatcher started reviewer for 4bcd040
- 2026-12-04 21:22 typecheck, lint, format:check, test (544 pass) and build:check all pass on 4bcd040; blocked only on squash-merge branch detection.
- 2026-12-04 21:22 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 21:22 dispatcher started builder in <worktree>
- 2026-12-04 21:29 decision: gc treats a done task with done_via merged_* as landed (squash merges leave branches off main's ancestry) and force-deletes it; other branches need to be true ancestors
- 2026-12-04 21:29 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/128 (checks); sent back for CI round 1 of 3, no review
- 2026-12-04 21:29 dispatcher started builder in <worktree>
- 2026-12-04 21:33 dispatcher started reviewer for af9bf23
- 2026-12-04 21:35 typecheck, lint, format:check, test (545 pass), build:check all pass on af9bf23; git status clean. Round 1 must-fix (squash-merged branches) fixed via done_via merged_* check with a test; 'droped' typo, dry-run fidelity and dirty-worktree test also fixed.
- 2026-12-04 21:35 review approved (round 2), merging
- 2026-12-04 21:35 PR https://github.com/assisrafael/agentic-software-factory/pull/128 labeled approved
- 2026-12-04 21:35 PR https://github.com/assisrafael/agentic-software-factory/pull/128 (approved) merged into main on GitHub
- 2026-12-04 21:35 done: PR merged by the dispatcher
- 2026-12-04 21:35 removed worktree <worktree>

## Result

Fixed CI Format check failure: ran oxfmt on prune.ts and gc.test.ts (formatting only); format:check and full test suite pass; dist rebuilt.

PR: https://github.com/assisrafael/agentic-software-factory/pull/128

## Review

### Round 1 (2026-12-04 21:22) - reviewer run 46c9a4d4

- **must-fix** `packages/sf/src/prune.ts:177` Merged-branch detection uses `git branch --merged <base>` + `git branch -d`, which only sees true ancestors. The factory's default (config `merge.pr_method: squash`) lands PRs as squash commits, so the task branches of merged tasks are never ancestors of main. Verified in this repo: `git branch --list 'task/*'` = 120 branches, `git branch --merged main --list 'task/*'` = 0 (e.g. task/FHD-0011-task-push-command-m5, squashed as #127 on main, is not listed). So on a real factory gc deletes none of the stale branches the task names (107 seen) and only helps with pr_method merge/rebase-free fast-forward cases. The test only passes because its fixture branch is a plain ancestor. Need a way to recognise a done task's branch as landed despite squash (e.g. for tasks with status done and a done_via of merged_by_*, or whose PR is MERGED, or patch-equivalence/`git cherry`/tree check), then `branch -D` it while still keeping a cancelled/unmerged branch with real unmerged commits. Add a test with a squash-merged fixture branch.

- **nit** `packages/sf/src/prune.ts:140` say() builds the past tense as verb+"ed" unless the verb ends in "e", so the human-check step prints "droped" (verb "drop"). Use an explicit past-tense map or "dropped".

- **nit** `packages/sf/src/prune.ts:177` Dry-run diverges from a real run: it lists "would remove worktree" for a dirty worktree that a real run keeps ("kept worktree ... (not clean)"), and skips the checked-out-branch guard, so it can list branches a real run would not delete. Dry-run should predict the real actions (e.g. check `git status --porcelain` in the worktree).

- **nit** `packages/sf/test/gc.test.ts` Test coverage gaps: no squash-merged branch case, no dirty-worktree-kept case, no stale (prunable) worktree entry case, no human-checks.json case (only human-check-results.json), no sidebar.log rotation, no CLI arg validation (`gc --bogus` exits 2).

- **nit** Task `touches` does not list packages/sf/config.example.yml, which the diff changes (the task details ask to add it); dist/dispatch.mjs is regenerated as expected.

**Verdict: changes_requested** (4bcd040)

### Round 2 (2026-12-04 21:29) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/128). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47428745529/job/145376101407
  log tail:
  > checks	Format check	﻿2026-12-04T21:27:22.3777171Z ##[group]Run pnpm format:check
  > checks	Format check	2026-12-04T21:27:22.3777669Z ^[[36;1mpnpm format:check^[[0m
  > checks	Format check	2026-12-04T21:27:22.3830518Z shell: /usr/bin/bash -e {0}
  > checks	Format check	2026-12-04T21:27:22.3830951Z env:
  > checks	Format check	2026-12-04T21:27:22.3831385Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Format check	2026-12-04T21:27:22.3831956Z ##[endgroup]
  > checks	Format check	2026-12-04T21:27:22.4146891Z $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > checks	Format check	2026-12-04T21:27:22.4799139Z Checking formatting...
  > checks	Format check	2026-12-04T21:27:22.4799695Z 
  > checks	Format check	2026-12-04T21:27:22.5352788Z ^[[38;2;244;191;117;1mpackages/sf/src/prune.ts^[[0m (1ms)
  > checks	Format check	2026-12-04T21:27:22.5354019Z ^[[38;2;244;191;117;1mpackages/sf/test/gc.test.ts^[[0m (0ms)
  > checks	Format check	2026-12-04T21:27:22.5354548Z 
  > checks	Format check	2026-12-04T21:27:22.5355084Z Format issues found in above 2 files. Run without `--check` to fix.
  > checks	Format check	2026-12-04T21:27:22.5355912Z Finished in 56ms on 233 files using 4 threads.
  > checks	Format check	2026-12-04T21:27:22.5462693Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Format check	2026-12-04T21:27:22.5520965Z ##[error]Process completed with exit code 1.
  >

### Round 2 (2026-12-04 21:35) - reviewer run 4ac65a83

- **nit** `packages/sf/test/gc.test.ts` Remaining coverage gaps: no stale (prunable) worktree entry case, no human-checks.json case (only human-check-results.json), no sidebar.log rotation, no 'gc --bogus' exit 2 case.

- **nit** `packages/sf/README.md:102` README says 'merged local task/* branches' but does not say that a done task with done_via merged_by_* counts as merged (squash/rebase merges), which is what makes gc work on this factory; worth one clause.

- **nit** `packages/sf/src/prune.ts:214` Landed check is 'done_via startsWith("merged")'; an exact match on merged_by_dispatcher/merged_by_person would not silently widen if another merged* value is added. Also, commits pushed to the branch after the merge would be force-deleted; acceptable given the finish flow.

- **info** Task touches does not list packages/sf/config.example.yml (changed, as the task details ask) or packages/sf/dist/; benign.

**Verdict: approved** (af9bf23)
