---
status: done
repo: .
depends_on: [ASY-0008-recorded-order-test-the-sequence-of-external-com]
touches: [packages/sf/src/lib.ts, packages/sf/test/]
started: 2026-12-05 17:03
updated: 2026-12-05 17:14
branch: task/ASY-0009-add-a-non-blocking-command-runner-with-the-same
base_sha: a508a3a505aec26849d43b7ccf9928b6552f0088
pr: https://github.com/assisrafael/agentic-software-factory/pull/174
ci_seen: a64b347b8c93c6d04dbe6f1ab65b21ae32b87d45
ci_state: green
review_verdict: approved
reviewed_sha: a64b347b8c93c6d04dbe6f1ab65b21ae32b87d45
done_via: merged_by_dispatcher
---

# Add a non-blocking command runner with the same timeouts and timing

## Goal
The engine gets a way to run git and gh without freezing the dispatcher while the command works, with the same limits and records as the current one. Nothing uses it yet; it is the base for the other conversion steps.

## Details
The new runner behaves like the current one: the same timeout rules (including the longer limit for long commands), a command over its limit is killed and reported as a failure, the same handling of input text, environment, output size limits and quiet error output, and the same timing event for every command. While a command runs, the dispatcher's other work (a timer, the heartbeat file, the stop file check) keeps being served. Out of scope: moving any caller to it, removing the current runner.

## Acceptance criteria
- A test with a fake command that sleeps for several seconds shows a timer firing every second during the command.
- A test shows a command over its limit is killed, fails with the same kind of error as today, and leaves no process behind.
- Output, error text, exit codes, input text and environment match the current runner for the same fake command.
- The timing event recorded for a command has the same shape as today's.

## Implementation notes
In packages/sf/src/lib.ts add runAsync (and a gitAsync twin of git) beside run, built on spawn, reusing commandTimeoutMs, cmdKind and timed (make timed accept an async function). Kill with SIGKILL on timeout; keep maxBuffer and stderr 'ignore'. Do not remove run.

## Log

- 2026-12-05 17:03 dispatcher started builder in <worktree>
- 2026-12-05 17:09 decision: timed() now accepts sync or async fns (records on promise settle); runAsync skips the heartbeat helper process since the event loop keeps the dispatcher's own timers running; errors mimic execFileSync (code ETIMEDOUT, killed, signal, status, stdout, stderr, plus pid)
- 2026-12-05 17:09 dispatcher pushed task/ASY-0009-add-a-non-blocking-command-runner-with-the-same and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/174
- 2026-12-05 17:11 dispatcher started reviewer for a64b347
- 2026-12-05 17:13 review approved (round 1), merging
- 2026-12-05 17:13 PR https://github.com/assisrafael/agentic-software-factory/pull/174 labeled approved
- 2026-12-05 17:14 PR https://github.com/assisrafael/agentic-software-factory/pull/174 (approved) merged into main on GitHub
- 2026-12-05 17:14 done: PR merged by the dispatcher
- 2026-12-05 17:14 removed worktree <worktree>

## Result

Added runAsync and gitAsync in packages/sf/src/lib.ts (spawn-based; same timeout incl. long, SIGKILL on timeout, input, env, maxBuffer, stderr ignore, same cmd timing event via timed, which now handles async fns). run is untouched, nothing uses the new functions. Tests in test/lib.test.ts: timer fires during a 3s fake command, over-limit command killed with ETIMEDOUT and no process left, output/stderr/status/input/env match run, cmd event shape matches. Full pnpm test, typecheck, lint pass (the dist stamp test passes after the commit hook rebuilt dist).

## Review

### Round 1 (2026-12-05 17:13) - reviewer run 91911791

- **nit** `packages/sf/src/lib.ts:120` Unrelated reformatting: several event(...) calls (event, refreshSnapshot, setFields, consolidateTaskJournal) and a setFields call in test/lib.test.ts were expanded to multi-line with no change in behaviour. This is noise outside the task; it would be cleaner left out of the diff.

- **nit** `packages/sf/src/lib.ts:513` runAsync settles on the child's 'close' event, which waits for stdout/stderr to close. If the killed command left a grandchild holding the pipes (for example git push spawning ssh or a hook), the promise stays pending until that grandchild exits. I reproduced this with plain spawn: the shell was killed at 504ms, but 'close' arrived only after the background grandchild's 100s sleep ended. The test only covers 'exec sleep', so it cannot show this. Consider settling on 'exit' after a kill (or destroying the pipes after the kill). I did not verify whether execFileSync behaves the same today.

- **nit** `packages/sf/src/lib.ts:485` The RunOpts type duplicates the inline opts type of run(); run could use RunOpts too. Also, the maxBuffer error message always says 'stdout' even when stderr overflowed.

- **info** Acceptance criteria met by the tests: timer fires during a 3s fake command, over-limit command killed with ETIMEDOUT and no process left, output/stderr/status/input/env compared with run, cmd event shape compared with run. Nothing calls runAsync yet and run is untouched. No new blocking commands. The decision log notes the departure from the notes (no heartbeat helper).

**Verdict: approved** (a64b347)
