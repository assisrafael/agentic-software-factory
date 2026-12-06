---
status: done
repo: .
depends_on: [ASY-0010-non-blocking-twins-for-the-shared-git-and-gh-hel]
touches: [packages/sf/src/agents/provenance.ts, packages/sf/src/agents/publish.ts, packages/sf/src/agents/repocmds.ts, packages/sf/src/agents/trailerhook.ts, packages/sf/test/]
started: 2026-12-05 19:54
updated: 2026-12-05 20:13
branch: task/ASY-0011-non-blocking-twins-for-commit-provenance-the-pr
base_sha: 4da16579b8a297e5672a058b7be686dc9f9fc5d2
pr: https://github.com/assisrafael/agentic-software-factory/pull/181
ci_seen: 6b948dcf419abed393f56bfffdc34233ec56439b
ci_state: green
review_verdict: approved
reviewed_sha: 3b12fa0b554fb36119d3b5a72767d07206abe84a
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Non-blocking twins for commit provenance, the PR publisher and repo setup commands

## Goal
Checking commit provenance, publishing a pull request and running a repository's setup, fixup and build commands can be done without blocking the dispatcher, with identical results.

## Details
Setup and build commands can run for minutes, so they are the main cause of a frozen dispatcher today; their non-blocking version keeps the same time limit, output handling and failure reporting. The current versions stay until their callers are converted. Out of scope: converting callers.

## Acceptance criteria
- A test runs a fake setup command that takes several seconds and shows the timer still firing meanwhile.
- For provenance checks, publishing and fixups, tests show the same results and the same command sequence as the current versions.
- A setup command that exceeds its limit fails exactly as today.

## Implementation notes
agents/provenance.ts (git calls), agents/publish.ts (verifyPr, publishTask), agents/repocmds.ts (runCommand uses execFileSync sh -c; runSetup, runFixups), agents/trailerhook.ts if it runs git. Keep the timing event kind (setup etc.).

## Log

- 2026-12-05 17:40 dispatcher started builder in <worktree>
- 2026-12-05 17:46 decision: runAsync widened with 'sh', timeoutMs and kind options so runCommandAsync reuses it; runAsync now also settles on process exit after a kill (a killed shell's orphaned child held the pipes open for the full sleep). Timeout message of runCommandAsync is normalised to execFileSync's so failures read identically.
- 2026-12-05 17:46 dispatcher pushed task/ASY-0011-non-blocking-twins-for-commit-provenance-the-pr and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/181
- 2026-12-05 19:51 dispatcher started reviewer for c5b8705
- 2026-12-05 19:52 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 19:54 dispatcher started builder in <worktree>
- 2026-12-05 20:03 dispatcher started reviewer for 6b948dc
- 2026-12-05 20:04 review approved (round 2), merging
- 2026-12-05 20:05 PR https://github.com/assisrafael/agentic-software-factory/pull/181 labeled approved
- 2026-12-05 20:05 PR https://github.com/assisrafael/agentic-software-factory/pull/181 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 20:05 merged origin/main and pushed task/ASY-0011-non-blocking-twins-for-commit-provenance-the-pr to PR https://github.com/assisrafael/agentic-software-factory/pull/181; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/commands.ts, packages/sf/src/dispatch.ts, packages/sf/src/merge.ts, packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:05 dispatcher started reviewer for ab229c6
- 2026-12-05 20:09 review approved (round 2), merging
- 2026-12-05 20:09 PR https://github.com/assisrafael/agentic-software-factory/pull/181 labeled approved
- 2026-12-05 20:09 PR https://github.com/assisrafael/agentic-software-factory/pull/181 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 20:09 merged origin/main and pushed task/ASY-0011-non-blocking-twins-for-commit-provenance-the-pr to PR https://github.com/assisrafael/agentic-software-factory/pull/181; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/budget.ts, packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:09 dispatcher started reviewer for 3b12fa0
- 2026-12-05 20:13 review approved (round 2), merging
- 2026-12-05 20:13 PR https://github.com/assisrafael/agentic-software-factory/pull/181 labeled approved
- 2026-12-05 20:13 PR https://github.com/assisrafael/agentic-software-factory/pull/181 (approved) merged into main on GitHub
- 2026-12-05 20:13 done: PR merged by the dispatcher
- 2026-12-05 20:13 removed worktree <worktree>

## Result

Rework round 1: added test/async-twins-sequence.test.ts. A git and gh wrapper on PATH records argv; each twin and its sync version run against identical fixtures (bare remote, worktree, fixups, fake gh) and results, task-file log lines, git/gh command sequences, commits and remote refs are compared. Covers publishTask(Async) (create, rework edit, refused PR, missing branch), verifyPr, beforePush, runFixups, runSetup (lookup, failure message), fixBranchProvenance and installTrailerHook. Nit: setup timer test now 2 s via runSetupAsync (ticks >= 15), and the runCommandAsync timer test is 2 s too. Full pnpm test (685), lint, format:check and typecheck pass.

## Review

### Round 1 (2026-12-05 19:52) - reviewer run 9d328a9a

- **must-fix** `packages/sf/test/async-twins-agents.test.ts:1` Acceptance criterion 2 is not met for publishing and fixups: 'For provenance checks, publishing and fixups, tests show the same results and the same command sequence as the current versions.' grep finds no test using publishTaskAsync, verifyPrAsync, beforePushAsync, runFixupsAsync or runSetupAsync (only src/agents/publish.ts and repocmds.ts mention them). publishTaskAsync (about 70 lines, with its refuse/create/edit branches and log lines) and runFixupsAsync (commit of 'chore: fixups' with trailers, failures list) are therefore untested. Add tests that run each twin and its sync version against the same fixture (a fake gh on PATH that records its argv; a repo with a fixup command that changes a file) and compare results, task-file log lines and the recorded command sequence.

- **must-fix** `packages/sf/test/async-twins-agents.test.ts:4` Provenance and trailer-hook tests compare only outputs (rewritten/pushedBad counts, final message, tree, hook file), not the command sequence that criterion 2 asks for. Compare the git argv sequence of both versions too (for example with a git wrapper on PATH that logs its arguments).

- **nit** `packages/sf/test/async-twins-agents.test.ts:63` Criterion 1 asks for a fake setup command that takes several seconds; the test sleeps 0.6 s and asserts at least 5 ticks at 50 ms. It proves the point but is short of the wording and a little timing-sensitive on a loaded CI runner. Consider about 2 s with a looser tick bound. The test also calls runCommandAsync, not runSetupAsync, so the setup lookup (repoKey, cfg.setup) is not exercised.

- **info** `packages/sf/src/lib.ts:537` The runAsync change (settle on 'exit' after a kill, logged as a decision) is sound: it applies only when failure is set, and the timeout and maxBuffer paths settle once through the 'settled' guard. The ETIMEDOUT message of runCommandAsync matches execFileSync's 'spawnSync sh ETIMEDOUT' and the test compares them after a real 10 s timeout. No new blocking calls were added, and the existing sync versions are unchanged.

**Verdict: changes_requested** (c5b8705)

### Round 2 (2026-12-05 20:04) - reviewer run a8147e0a

- **info** `packages/sf/test/async-twins-sequence.test.ts:1` Round 1 must-fixes are resolved: the new test compares results, task-file log lines, git/gh argv sequences, commits and remote refs between each twin and its blocking version (publishTask, verifyPr, beforePush, runFixups, runSetup, fixBranchProvenance, installTrailerHook). The setup timer test now runs runSetupAsync for 2 s with ticks >= 15. I ran both twin test files: 8 pass, 0 fail. No new blocking calls and no out-of-scope changes.

**Verdict: approved** (6b948dc)

### Round 3 (2026-12-05 20:09) - reviewer run 537e0de3

- **info** Round 2 findings stay resolved. Changes since the approved 6b948dc are only the merge of origin/main (merge.ts, view.ts, dispatch.ts, hooks and their dist/tests); no twin code changed. typecheck, lint, format:check, build:check clean; pnpm test 691 pass, 0 fail. No new blocking calls, no out-of-scope changes.

**Verdict: approved** (ab229c6)

### Round 4 (2026-12-05 20:13) - reviewer run d996f271

- **info** Round 3 findings stay resolved. Changes since the approved ab229c6 are only the merge of origin/main (budget.ts, view.ts, view.test.ts and their dist); no twin code changed. typecheck, lint, format:check, build:check clean; pnpm test 693 pass, 0 fail. No new blocking calls, no out-of-scope changes.

**Verdict: approved** (3b12fa0)
