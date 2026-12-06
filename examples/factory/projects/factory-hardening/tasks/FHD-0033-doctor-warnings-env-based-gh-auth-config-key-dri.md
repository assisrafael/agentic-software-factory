---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0028]
touches: [packages/sf/src/doctor.ts, packages/sf/src/human.ts, packages/sf/src/init.ts, packages/sf/src/dispatch.ts, packages/sf/config.example.yml, packages/sf/src/agents/planner.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 03:11
updated: 2026-12-05 03:22
branch: task/FHD-0033-doctor-warnings-env-based-gh-auth-config-key-dri
base_sha: 3905dd5f6436d772ac884b0dd8e6fc43e8a005b6
pr: https://github.com/assisrafael/agentic-software-factory/pull/147
ci_seen: 35bf821d6c4320e68a19c5dcdd9f6b25b1af60ab
ci_state: green
review_verdict: approved
reviewed_sha: 8de8508cf04ffb3e51412d0595e5cc446ddd85bd
rework_round: 1
rework_reason: review
conflict_round: 1
done_via: merged_by_dispatcher
---

# Doctor warnings: env-based gh auth, config key drift, box size (E8, O2, E14)

## Goal
`doctor` warns about three environment problems the review found. Findings E8, O2, E14 (box size part).

## Details
- E8: a planner-written human `check:` that uses `gh` never passes when auth comes from `GH_TOKEN`: `.dispatcher/human-check-results.json` holds "gh auth login" for RVW-0012 because checks run with a stripped environment (README:50, `human.ts:48`) while README:51 says they use the dispatcher's `gh` credentials (true only for file-based auth). `doctor` warns when `gh` auth is env-based; fix README:51; the planner prompt tells planners not to use `gh` in a `check:` when so. Do NOT pass tokens into checks; an opt-in `human.check_env: [GH_TOKEN]` is allowed only if documented as a deliberate choice (a decision worth recording in the Log).
- O2: the sample `config.yml` lacks the `feedback`, `retention`, `human`, `budget` and `merge.protected_paths` keys; `migrate` only adds keys on a version bump; `doctor` says "parses with no warnings". `doctor` warns about keys present in `config.example.yml` but absent from `config.yml`; `migrate --add-missing-keys` adds them as commented defaults without a version bump. Do not edit `examples/factory/config.yml` itself.
- E14: `doctor` reports box memory/CPUs against `dispatcher.max_parallel_workers` (README:150 recommends 8 GB / 4 CPUs).

## Acceptance criteria
- Tests for each of the three warnings and for `migrate --add-missing-keys` (a second run is a no-op).
- `doctor --json` stays pure JSON. README documents the checks. All repo checks pass.

## Log

- 2026-12-05 01:44 dispatcher started builder in <worktree>
- 2026-12-05 01:52 decision: No human.check_env opt-in added: tokens stay out of checks; README says so. Doctor's config-key check treats commented defaults as present so migrate --add-missing-keys is idempotent (logic in sf, core untouched).
- 2026-12-05 01:53 dispatcher pushed task/FHD-0033-doctor-warnings-env-based-gh-auth-config-key-dri and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/147
- 2026-12-05 01:55 dispatcher started reviewer for 35bf821
- 2026-12-05 01:55 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 01:55 dispatcher started builder in <worktree>
- 2026-12-05 01:56 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10am (UTC)); back to todo, new agents wait until 03:11 UTC
- 2026-12-05 03:11 dispatcher started builder in <worktree>
- 2026-12-05 03:17 dispatcher started reviewer for dfd7376
- 2026-12-05 03:18 review approved (round 2), merging
- 2026-12-05 03:18 PR https://github.com/assisrafael/agentic-software-factory/pull/147 labeled approved
- 2026-12-05 03:18 PR https://github.com/assisrafael/agentic-software-factory/pull/147 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 03:18 merging the base branch conflicted in packages/sf/dist/.src-hash, packages/sf/dist/dispatch.mjs; started a resolver (round 1 of 5)
- 2026-12-05 03:20 Only generated dist files conflicted (packages/sf/dist/.src-hash, dispatch.mjs): took ours, regenerated with pnpm build, added. Tests (625), lint and typecheck pass.
- 2026-12-05 03:20 conflicts resolved at 8de8508; the new tip gets a new review
- 2026-12-05 03:20 pushed task/FHD-0033-doctor-warnings-env-based-gh-auth-config-key-dri to PR https://github.com/assisrafael/agentic-software-factory/pull/147
- 2026-12-05 03:20 pushed task/FHD-0033-doctor-warnings-env-based-gh-auth-config-key-dri: GitHub had dfd7376, the tip is 8de8508
- 2026-12-05 03:21 dispatcher started reviewer for 8de8508
- 2026-12-05 03:21 Round 3: only change since approved dfd7376 is the merge of origin/main (resolver regenerated dist). Feature files (add-missing-keys, doctor, mem, tests, planner prompt) unchanged vs the approved tip; diff vs origin/main is limited to the task's touches. CI green on this tip.
- 2026-12-05 03:22 review approved (round 2), merging
- 2026-12-05 03:22 PR https://github.com/assisrafael/agentic-software-factory/pull/147 labeled approved
- 2026-12-05 03:22 PR https://github.com/assisrafael/agentic-software-factory/pull/147 (approved) merged into main on GitHub
- 2026-12-05 03:22 done: PR merged by the dispatcher
- 2026-12-05 03:22 removed worktree <worktree>

## Result

Rework round 1: fixed the non-idempotent migrate --add-missing-keys. Each missing key is now written under its own commented '# section:' header, so a second run is a no-op and doctor's config keys warning clears (checked on a multi-section config and on a copy of examples/factory/config.yml; two new tests). Nits: single core call, memTotalMb moved to src/mem.ts. typecheck, lint, format and full test suite pass (617/617; one earlier failure was a transient git-hash test run alongside other commands, passing on rerun).

## Review

### Round 1 (2026-12-05 01:55) - reviewer run dfa401da

- **must-fix** `packages/sf/src/add-missing-keys.ts:5` `migrate --add-missing-keys` is not idempotent on the real sample config. I ran withMissingKeys() on examples/factory/config.yml (unchanged), then again on its own output: run 1 adds 20 keys, run 2 "adds" 5 more (dispatcher.min_free_mb, dispatcher.max_parallel... no: dispatcher.min_free_mb, dispatcher.max_pass_failures, dispatcher.exit_when_idle, scheduler.ignore, scheduler.soft_paths) and would append a duplicate block. Cause: the appended commented keys (` # min_free_mb: 256`) land at the end of the file, and uncomment() re-indents them under whichever section precedes them, not under their own section, so core does not see them as dispatcher.*/scheduler.* keys. The same misplacement means `doctor`'s "config keys" warning stays on after running the migrate it recommends. The acceptance criterion "a second run is a no-op" and the README claim fail for a config that already has some sections (the real case); the test only uses a 2-line config where all 65 keys are appended with section headers. Fix: write each missing key under its own commented `# section:` header (or track what was added in a way that survives the round trip, e.g. emit `# section:` headers for every added group) and add a test that runs twice on a copy of examples/factory/config.yml (or a config with several active sections) and checks doctor shows no "config keys" warning afterwards.

- **nit** `packages/sf/src/add-missing-keys.ts:28` Dead/odd code: `const body = fresh` alias and comments; also withMissingKeys re-runs addMissingConfigKeys twice (missingConfigKeys then again). Simplify to one call.

- **nit** `packages/sf/src/add-missing-keys.ts:44` memTotalMb() (box memory probe) lives in add-missing-keys.ts; it belongs in doctor.ts or its own module.

- **info** Rest checks out: env-based gh auth warning (GH_TOKEN/GITHUB_TOKEN), README:51 fix, planner prompt note, box size check, no tokens passed into checks, examples/factory/config.yml untouched, dist rebuilt. human.check_env opt-in not added, recorded in the Log.

**Verdict: changes_requested** (35bf821)

### Round 2 (2026-12-05 03:18) - reviewer run 75b6b0e8

- **info** Round 1 must-fix resolved: each missing key is written under its own commented '# section:' header. Verified on a copy of examples/factory/config.yml: run 1 adds 14 keys, run 2 adds none and the text is identical. doctor tests pass 22/22, including the two new idempotence tests (one runs the CLI twice and checks doctor shows no 'config keys' warning). Both nits fixed (single core call; memTotalMb moved to src/mem.ts). The sample config is untouched.

**Verdict: approved** (dfd7376)

### Round 3 (2026-12-05 03:21) - reviewer run 7128ec29

**Verdict: approved** (8de8508)
