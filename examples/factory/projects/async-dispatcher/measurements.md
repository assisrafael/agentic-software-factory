# async-dispatcher: measurements

Milestone 1. Read from the code at `b67be97` (FHD-0005, FHD-0026 and FHD-0032 merged). The numbers part (pass duration, longest command, time without a heartbeat) is a separate task and goes below the Map.

## Map

### How a call blocks

Every external call is synchronous: `run()` (`lib.ts:337`) wraps `execFileSync` and is the only way the engine runs `git` and `gh` (`git()` `lib.ts:369`, `gitOk()` `lib.ts:450`, `pushBranch`, `setApprovedLabel`, `ci.ts` `gh()`). It always has a timeout (`commandTimeoutMs`, `lib.ts:272`: `dispatcher.command_timeout_seconds`, default 120 s; x3 = 360 s for `git push`, `gh pr merge` and `gh run ...`; `SIGKILL` on expiry, which throws like any failed call). While it blocks, the Node event loop is stopped: no timer, no `fs.watch`, no stop-file check, no agent completion handling. Only the heartbeat file stays fresh (`beatIfDue`/`withHeartbeat`, `lib.ts:293-330`: a helper process writes it for any call whose timeout is 30 s or more; shorter calls beat before the call only).

So **"can hang" below means: can block for up to its timeout** (120 s, or 360 s for the long ones), with nothing but the heartbeat served. "No" means local and normally milliseconds; it is still bounded by the same timeout.

### Call sites

| File | Function(s) (line) | Command | Network | Can hang | Why |
|---|---|---|---|---|---|
| `lib.ts` | `run` (337) | `execFileSync(git\|gh)` | n/a | n/a | The single wrapper; timeout always set, see above |
| `lib.ts` | `pushBranch` (376): 1 to 3 calls | `git push`; on a diverged `task/*` branch `git ls-remote`, `git push --force-with-lease` | yes | yes (360 s push) | remote round trip; long timeout |
| `lib.ts` | `setApprovedLabel` (390): up to 2 | `gh label create`, `gh pr edit --add/--remove-label` | yes | yes (120 s) | GitHub API |
| `lib.ts` | `setHoldState` (416): up to 4 | `gh pr ready [--undo]`, `gh label create`, `gh pr edit` | yes | yes (120 s) | GitHub API |
| `lib.ts` | `syncBaseFromRemote` (460): 3 | `git fetch origin <base>`, `rev-parse`, `merge --ff-only` | fetch only | yes (fetch) | network fetch; the ff-merge also runs repo git hooks (a build) |
| `lib.ts` | `startPoint` (476): 1 + 4 local | `git remote get-url`, `git fetch origin <base>`, `rev-parse` x3, `merge-base` | fetch only | yes (fetch) | network fetch |
| `lib.ts` | `baseBranch` (495): 1 to 3 | `git symbolic-ref`, `rev-parse` | no | no | local refs; called by many callers per pass |
| `lib.ts` | `finish` (508): 3 + 1 | `git diff --numstat`, `rev-list --count`, `git worktree remove` | no | no | local; `worktree remove` deletes a tree (disk only) |
| `lib.ts` | `withHeartbeat` (317) | `spawn(node -e ...)` helper | no | no | detached helper, async spawn, killed in `finally` |
| `merge.ts` | `landPr` (56): 1 + `pushBranch` + `setApprovedLabel` + `syncBaseFromRemote` | `gh pr merge` | yes | yes (360 s) | GitHub merge; the longest chain in the pass (push, label, merge, fetch, ff, up to 9 calls in series) |
| `merge.ts` | `resolveConflict` (72): 3 | `git merge --abort` | no | no | local |
| `merge.ts` | `resolveNow` (113): 10 | `rev-parse` x4, `status --porcelain`, `fetch origin`, `merge --no-edit`, `diff --name-only`, `merge --abort` x2 | fetch | yes (fetch, merge) | fetch is network; `git merge` in a worktree runs the repo's `pre-merge-commit`/`post-merge` hooks, which run `pnpm build` here (CLAUDE.md "Git hooks") |
| `merge.ts` | `syncBranch` (226): 7 + `pushTip` | `merge-base`, `diff --name-only` x3, `rev-parse`, `merge --no-edit`, `merge --abort`; then `git push` | push only | yes (merge hooks, push) | same hook cost on `merge`; push is network |
| `merge.ts` | `syncPr` (294): 4 | `rev-parse`, `status --porcelain`, `fetch origin`, `rev-parse` | fetch | yes (fetch) | network fetch |
| `merge.ts` | `factoryWrote` (384): 3 | `cat-file -e`, `fetch -q origin <branch>`, `log -1` | fetch (only when the commit is unknown locally) | yes | network fetch |
| `merge.ts` | `pushUnseenTip` (400): 1 + `pushTip` | `merge-base --is-ancestor`, `git push` | push | yes (360 s) | network push |
| `merge.ts` | `prSignals` (425): 2 per review task with a PR | `rev-parse --verify`, `rev-parse` | no | no | local; per task per pass |
| `merge.ts` | `guardIdle` (514): 2 per task | `rev-parse --verify`, `rev-parse` | no | no | local |
| `merge.ts` | `protectedHits` (532): 1 | `git diff --name-only base...branch` | no | no | local |
| `merge.ts` | `mergeApproved` (575): 9 + `syncBranch` + `landPr` | `rev-parse` x4, `rev-parse --abbrev-ref`, `status --porcelain` (large tree), `merge-base --is-ancestor`, `merge --ff-only` | no (the nested `landPr`/`syncBranch` are network) | yes (`merge --ff-only` runs hooks; the nested calls) | the direct sites are local, the nested chain is not |
| `merge.ts` | total | 42 direct `git`/`gitOk`/`run` sites in 12 functions | | | |
| `ci.ts` | `readView` (65) / `fetchView` (74) : 1 per PR per pass (cached by `viewCache`; again after a push, `fresh`) | `gh pr view --json mergeable,...,statusCheckRollup,reviews,comments,...` | yes | yes (120 s) | GitHub API; the biggest per-pass network cost, scales with review tasks |
| `ci.ts` | `rerunFailed` (88): up to 1 per failing run | `gh run rerun <id> --failed` | yes | yes (360 s, `run` is long) | GitHub API |
| `ci.ts` | code-scanning and failure excerpt (164, 182, 192): 3 | `gh api .../code-scanning/alerts`, `gh run view --json jobs`, `gh run view --log-failed` | yes | yes (360 s for `run view`; log can be large, `maxBuffer` 64 MB) | GitHub API, large output |
| `agents/resolver.ts` | `incoming` (42): 2 | `git merge-base`, `git log` | no | no | local |
| `agents/resolver.ts` | `startResolver` (100): 2 + the abort in `onError` | `rev-parse`; `merge --abort` (131) | no | no | local; the agent itself starts with `spawn` (async, detached) |
| `agents/resolver.ts` | `collectResolvers` (143): 4 | `gitOk MERGE_HEAD`, `gitOk --verify`, `rev-parse`, `merge --abort` | no | no | local |
| `agents/provenance.ts` | `fixBranchProvenance` (22): about 6 per commit, up to 3 `rev-list`/`log`; ~1 + 6n | `rev-parse`, `rev-list`, `branch -r --contains`, `log`, `rev-parse ^{tree}`, `update-ref`; `commitTree` (87) runs `git commit-tree` | no | no | local, but cost grows with the commits of a branch (called from `agents/builder.ts:208`, in the builder collection) |
| `dispatch.ts` | main loop (575) | none synchronous | n/a | n/a | only `spawn(... 'run')` (158, detached restart helper) and `await sleepMs/sleepUntil` (169, 610); but it calls `updater.step()` (`selfupdate.ts`: `execFileSync('pnpm', ['build'], timeout 5 min)` at 251, wrapped in `withHeartbeat`) and `pruneIfDue` between passes |
| `pass.ts` | `passBody` step 2 (93) | `gh pr view --json state` (no repo checkout) | yes | yes (120 s) | only when the task's repo folder is missing; otherwise `readView` |
| `pass.ts` | `passBody` (125, 139, 152): 3 per review task without a PR | `gitOk --verify`, `rev-parse`, `gitOk merge-base --is-ancestor` | no | no | local |

Also synchronous but outside the listed files: `agents/repocmds.ts:26` (`execFileSync('sh', ['-c', cmd])`, a declared setup/fixup command, 10x the timeout = 20 min, under `withHeartbeat`), `agents/builder.ts:151,156` (`git worktree add`, which checks out a tree and may run `post-checkout` hooks), `human.ts:154` (a human task's `check:` command via `spawnSync`) and `doctor.ts:40` (20 s, command `doctor` only). Agents are started with an async detached `spawn` (`agents/run.ts:177`) and never block.

### What the map says

- Every blocking call is bounded: the longest single wait is 360 s (push, `gh pr merge`, `gh run ...`), and a setup command can reach 20 min. Nothing waits forever, but a pass is the **sum** of its calls and has no budget of its own: with N review tasks it makes about N `gh pr view` calls plus the per-task `git` calls, and `landPr` alone chains up to 9 serial calls.
- The network calls are `gh` (all of `ci.ts`, `setApprovedLabel`, the draft/label helper, `gh pr merge`, `pass.ts:93`) and `git fetch`/`push`/`ls-remote` (`syncBaseFromRemote`, `startPoint`, `resolveNow`, `syncPr`, `factoryWrote`, `pushBranch`).
- Local `git` calls are not free of hang risk: `git merge`/`merge --ff-only`/`worktree add` run the repository's git hooks, and in this repo they rebuild `dist/` (`pnpm build`, `pnpm install --frozen-lockfile` when `node_modules` is missing). `execFileSync` kills only the direct child on timeout; a hook's grandchild may keep the pipes open (not tested here).
- The heartbeat is the only thing that survives a long call. The stop file is read once per loop, after the pass (`dispatch.ts:595`), so a stop request waits for the whole pass; agent completions, config edits and the sidebar's data are served on the next pass, not during one.

## Pass-time assumptions

Each item is something the pass relies on that holds only because one synchronous pass runs alone in the dispatcher process.

| # | Assumption | Where |
|---|---|---|
| 1 | One pass at a time, no overlap with the sleep: `pass()` runs to the end before the stop file, config and agent records are looked at again. Nothing can ask the loop to stop or to act earlier. | `dispatch.ts:575-612`, `pass.ts:52-59` |
| 2 | The task list is a snapshot: `listTasks()` is read at the start of each step and reused for the whole step (`tasks = listTasks()` after steps 0 and 1), so a task seen as `review` is still `review` when a later call in the step acts on it. Nothing else changes a task file during the pass. | `pass.ts:70-81`, `merge.ts:427`, `merge.ts:577` |
| 3 | Check-then-act on git state with no lock: the branch tip is read (`rev-parse`), compared with `reviewed_sha`, then pushed or merged many calls (seconds to minutes) later. It assumes nothing moves the branch in between (the `live()` check of builders, reviewers and resolvers is made once, before). | `merge.ts:434` vs `403-420`; `merge.ts:588-590` vs `644-651`; `merge.ts:253` |
| 4 | The dispatcher is the only writer of task files, and read-modify-write has no lock: `setFields`/`appendLog` read the file, change it and write it back, then refresh the snapshot. Agents report through journals, which are read only at the start of the pass. | `lib.ts:228-251` (and `coreSetFields`), `lib.ts:678` (`consolidateJournals`), `pass.ts:73-76` |
| 5 | Journal reads happen once per pass at the start (step 0, plus the final sweep of agents that just ended); a report written while the pass runs is applied on the next one. Ordering "journal, then collect, then merge" is fixed by the position of the calls. | `pass.ts:72-76`, `pass.ts:80-85` |
| 6 | Module-level mutable state is shared across the whole pass: the PR view cache (`viewCache`, turned on and off by `pass()`, a `fresh` read after a push), the snapshot warning sink (`setSnapshotSay`), the cached command timeout (`timeoutCache`) and the heartbeat's `lastBeat`/`beatEnabled`. Two passes, or per-task work, interleaving at an `await` would share and clear them. | `ci.ts:57-72`, `pass.ts:52-59,73`, `lib.ts:183,272-290,293-300` |
| 7 | The main checkout's cleanliness is checked, then used: for a task without a PR the base must be checked out and clean, and the dispatcher's own task-file writes can make it dirty. Today the dispatcher cannot write between the `status --porcelain` and the `merge --ff-only`, because it is the same thread. | `merge.ts:597-602` vs `651` |
| 8 | A resolver start assumes the worktree stays in the half-merged state (`MERGE_HEAD`) from the failed `git merge` to `spawnClaude`, and aborts the merge if the start fails; `collectResolvers` and `resolveNow`/`syncPr` test `MERGE_HEAD` to tell "resolver still working" from "left over". | `merge.ts:72-110`, `125`, `301`; `agents/resolver.ts:100-141`, `174`, `198` |
| 9 | The slot `budget` is a shared counter spent in priority order (resolvers, reviewers, scouts, builders) and handed down by reference; the order of the calls is the policy. | `pass.ts:190-201` (`agentBudget`), `merge.ts:575` (`budget` parameter) |
| 10 | `finish()` is non-atomic and assumes nobody else touches the task: it writes `done`, appends the log, deletes the journal and offset, then removes the worktree; a crash between the steps is repaired by the next pass, not by a transaction. | `lib.ts:508-550` |
| 11 | Heartbeat by helper process: because no timer can fire inside a synchronous call, a separate process writes the file while a long call runs. This is a workaround for point 1, and it exists per call (`spawn` + `kill` each time). | `lib.ts:293-330` |

## Verdict on the project's guess

The guess in Decisions ("the loop and the pass assume nothing else runs while a pass works") is **confirmed, with one refinement**. The pass is single-threaded and sequential in the dispatcher process, and items 1 to 8 above depend on it: no lock, no transaction, check-then-act across calls that take seconds to minutes, a snapshot task list, one shared view cache. But the assumption is about the **dispatcher**: agents, people and GitHub already act during a pass, and the code treats them as concurrent (it re-reads the PR view after a push, compares `reviewed_sha` to the tip, tolerates a missing worktree or a failed push and retries next pass). What is not protected is any second piece of work inside the dispatcher process. Consequences for the options, to be weighed in milestone 2:

- (a) keeps all eleven assumptions as they are; it only changes how a call waits.
- (b) keeps 1 to 5 and 7 to 10 if tasks are handled one after another, but needs 6 checked (module state) and a rule for what `await` may interleave with (the stop file, the sidebar).
- (c) breaks 2, 3, 4, 6, 7 and 9 and needs a per-task lock plus a shared view cache and budget with ownership.

## Numbers

**Result: the existing log is too thin to give pass duration, per-command time or heartbeat gaps. None of the three is recorded, so no figure is invented below.** What exists is reported, with the commands to repeat it.

### What is and is not recorded

| Wanted | Recorded? | Why |
|---|---|---|
| Pass duration (median, p95, max) | No | `dispatcher.log` gets a line only when something happens (`dispatch.ts:594`); a pass that does nothing writes nothing, and no start/end of a pass is logged. `events.jsonl` and `metrics.tsv` are per task (queue, work, review times), not per pass. |
| Longest single external command, and which | No | `run()` (`lib.ts:337`) does not time or log its calls. A timeout would only show as a failed call, and there are 0 matches for `timed out`, `ETIMEDOUT` or `SIGKILL` in the log. |
| Longest time without a heartbeat | No | `.dispatcher/heartbeat` holds only the last value (an epoch second, rewritten in place); there is no history. |

### Window

- Log: `examples/factory/.dispatcher/dispatcher.log`, 23128 lines, 2026-12-02 00:18 to 2026-12-05 10:23, 90 dispatcher starts.
- Final loop: started 2026-12-05 03:49 (pid 1661175, log line 22747), 382 log lines up to 10:23. FHD-0005 (heartbeat during long passes, #120, merged 2026-12-04 16:03) predates it; the Map's read of `b67be97` already counted FHD-0026 and FHD-0032 as merged.
- Passes covered: **not countable** from the log (idle passes leave no line). With `poll_interval_minutes` = 1 the 6 h 34 min window holds at most about 390 passes; this is an upper bound from the config, not a measurement.

### What the log does show

- `pass failed` lines: 5, all on 2026-12-04 between 12:18 and 12:21 (up to 4 in a row), all `ENOMEM ... scandir '.../examples/factory/projects'` (the host ran out of memory; not a slow call). None since.
- No command timeout recorded in the whole window.
- Builder run time (`builder_finished.wall_ms`): longest 1 386 604 ms (23 min), median 88 047 ms (1 min 28 s). These are agents (async, they never block a pass), not engine commands.
- Gaps between consecutive events reach hours, but that is idle time with nothing to do, not pass time.

### Commands used (repeatable)

Run from `examples/factory/.dispatcher`:

```sh
head -1 dispatcher.log; tail -1 dispatcher.log                      # window
wc -l < dispatcher.log; grep -c 'dispatcher started' dispatcher.log
grep -ciE 'timed out|ETIMEDOUT|SIGKILL' dispatcher.log              # command timeouts: 0
grep -E '^\[.*\] pass failed' dispatcher.log | cut -c1-120         # failed passes
jq -r 'select(.type=="builder_finished")|.wall_ms' events.jsonl | sort -n   # agent wall times
```

To get the real numbers the engine has to record them first (out of scope here, `packages/` is untouched): a log line or metric per pass (start, end), the elapsed time of each `run()` call with its command, and a heartbeat history or a "longest gap" counter. A timed `dispatch.mjs dry-run` would give one pass duration (it makes the same `gh` calls), but it was not run for this task.

### Where time goes and what can hang (from the Map, not measured)

1. A pass is the sum of its synchronous calls; with N review tasks it makes about N `gh pr view` calls (`ci.ts` `readView`) plus per-task local `git`, and has no budget of its own.
2. The largest costs by design are network calls: `gh pr merge` and `git push` (360 s limit each) and `landPr`, a chain of up to 9 serial calls.
3. Local `git merge`, `merge --ff-only` and `worktree add` run repo hooks that rebuild `dist/` (`pnpm build`), so "local" calls can also take minutes.
4. Every call is bounded (120 s, 360 s, 20 min for a repo setup command), so the worst pass is long but finite; only the heartbeat is served meanwhile and the stop file is read once per loop.
5. The one real failure in the window was memory (`ENOMEM`), not a hang; whether passes are slow is unknown until per-pass timing exists, the first thing milestone 2 should add.
