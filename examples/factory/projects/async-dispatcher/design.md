# async-dispatcher: design

Milestone 2, part 1: options (a) and (b). Option (c) and the recommendation come in ASY-0004, the decision in ASY-0005. Document only: no file under `packages/` changes.

Sources: the **Map** and **Pass-time assumptions** in `measurements.md` (cited as "Map", "A1".."A11") and its **Numbers** section ("Numbers"). Rule when options conflict: responsiveness wins over throughput (approved Decision in `project.md`): heartbeat, stop requests and agent completions served within seconds during a slow command, and lowest risk to task state. Non-goals hold for both options: no change to the task file format, the journal protocol or the agents' CLIs.

## What the numbers allow us to claim

Numbers found that the log records none of: pass duration, longest command, longest time without a heartbeat. So neither option can be justified by a measured pass time. Both are justified by the Map's bound instead: a pass is the sum of its synchronous calls with no budget of its own, each call is bounded (120 s, 360 s for push, `gh pr merge`, `gh run ...`, 20 min for a repo setup command), and the stop file is read once per loop (the stop-file check in `dispatch.ts`'s main loop), so a stop request waits for the whole pass. Numbers also shows no command timeout in 6 h 34 min and one real failure (`ENOMEM`, not a hang). Consequence for both options: **the first step must add per-pass and per-call timing** (the gap Numbers names), so the effort and gains below can be checked afterwards.

## Common to both options

- A `Runner` seam: one function through which every external command goes, so tests can replace it with a fake. Today that seam is `run()` in `lib.ts`; the call sites in `agents/repocmds.ts`, `human.ts`, `agents/builder.ts` and `selfupdate.ts` bypass it (Map, "Also synchronous").
- Timing: `run()` records command, elapsed ms and outcome; `pass()` logs start and end. Needed by both to produce the missing Numbers.
- A cancel signal: the stop file (and later, agent completion) is checked at defined points; on stop, the in-flight child is killed and the pass ends at the next safe point (below).
- Safe points are the places where abandoning a pass leaves state that the next pass already repairs (A10: `finish()` is repaired by the next pass; failed push and missing worktree are tolerated, Verdict). Never abandon between `setFields` and its `appendLog`, nor between a `git merge` that left `MERGE_HEAD` and the resolver start (A8): finish that unit, then stop.

## Option (a): synchronous pass, every command through `spawn` with a short poll

Keep `pass()` and everything it calls as ordinary synchronous functions. Replace `execFileSync` inside `run()` by a child started with `spawn` but **never observed through the event loop**, plus a loop that, every ~200 ms, beats the heartbeat, checks the stop file and the call's own deadline. The loop sleeps with `Atomics.wait` on a `SharedArrayBuffer`, so call sites keep returning strings.

**Feasibility of the mechanism.** A synchronous loop never runs the event loop, so the child's `'data'`, `'exit'` and `'close'` events are never delivered and the child cannot be reaped. The design therefore does not use them. It uses the file-based variant:

- stdout and stderr are redirected to two temp files (`openSync` fds passed in `stdio`); `input` is written to a third temp file used as stdin. No pipe exists, so a grandchild that keeps the fds open (git hooks) cannot block completion either.
- The child is `sh -c '"$@"; echo $? > "$STATUS"' sh <cmd> <args>`, started `detached: true`. The exit code is read from the status file, which also covers signals (128+n). `process.kill(pid, 0)` is not used to detect the end: it succeeds on an unreaped zombie. The status file appears once the command has exited, which is the completion signal.
- Each poll: `existsSync(STATUS)`; on completion read the three files (`readFileSync`), enforce `maxBuffer` against `statSync` size (a child exceeding it is killed, as today), delete the files, return or throw as `execFileSync` does. Output is read at the end, not streamed, which matches `execFileSync`.
- Kill (stop or timeout): `process.kill(-pid, 'SIGTERM')`, then `SIGKILL` after a short grace, on the process group.
- The wrapper `sh` stays a zombie until the event loop next runs (the awaits of the dispatch loop between passes), which reaps it. A pass issues at most hundreds of calls, so this is bounded and harmless; `child.unref()` keeps it from holding the process.
- Not chosen: a worker thread or helper process doing the polling is the A11 helper again, with its per-call spawn cost; a plain blocking wrapper has no way to beat the heartbeat or see the stop file.

### Changes

- `lib.ts`: rewrite `run()` as the temp-file spawn + poll described above (keeping `maxBuffer`, `input`, `env`, `cwd`, `stderr` options; temp files in a per-call directory under `os.tmpdir()`, removed in a `finally`), enforces `commandTimeoutMs`, and kills the **process group** (`detached: true`, `kill(-pid)`), which also fixes the Map's grandchild-keeps-pipes-open risk for git hooks. `withHeartbeat` and the helper process (in `lib.ts`, A11) are deleted: the loop beats in-process, once per poll. `beatIfDue` stays.
- A stop request makes `run()` kill the child and throw a `StopRequested` error. `pass.ts` catches it at the step level (the `guardedPass` wrapper already turns thrown errors into a counted failure, so a distinct class is needed so a stop is not counted against `max_pass_failures`) and `dispatch.ts` exits through its normal stop branch (the stop-file check in `dispatch.ts`'s main loop).
- Callers outside `run()` that use `execFileSync`/`spawnSync` directly (`repocmds.ts`, `selfupdate.ts`, `human.ts`, `builder.ts`) move to the same helper (a `runShell`/`runCmd` sibling). The Map lists these as the 20 min and 5 min waits, the longest in the engine.
- Order of work: (1) timing and the seam, no behaviour change; (2) new `run()` with the poll, behind a flag `dispatcher.poll_commands` (default on after tests) so it can be turned off without a release; (3) the bypassing call sites; (4) remove the heartbeat helper process.
- Untouched: `pass.ts`, `merge.ts`, `ci.ts`, `agents/*` bodies. No call site changes signature.

### Risk to task state

Lowest of any option. Control flow, call order and the task snapshot are unchanged, so A1 to A5 and A7 to A10 hold exactly as today (Map verdict: "(a) keeps all eleven assumptions"). A6 (module state) is unchanged: nothing interleaves. The only new risk is the abort: a call killed mid-way by a stop request. Git is the concern (a killed `git merge` leaves `MERGE_HEAD`, a killed `git push` leaves nothing, a killed `git worktree add` leaves a partial tree). Mitigation: stop is honored only for commands that are idempotent or already repaired (`fetch`, `push`, `gh ...`, `rev-parse`); for `merge`, `worktree add` and setup commands the poll still beats the heartbeat but does not kill on stop, it lets the unit finish (bounded by the same timeouts). A half-written task file cannot result: the writes (`setFields`, `appendLog`, A4) are plain synchronous file writes and are never inside a polled call.

### What it does for the Map's can-hang calls

- Heartbeat: served by the loop itself, no helper process, at every poll (200 ms resolution) for every call, not only those with a 30 s or longer timeout. Fixes A11's per-call spawn cost.
- Stop request: seen within one poll (about 0.2 s) in all network calls (the Map's `pushBranch`, `landPr` chain, `readView`, `syncBaseFromRemote`, `startPoint`, `syncPr`, `factoryWrote`, `pushUnseenTip`, `rerunFailed`, `gh run view`), instead of after the whole pass. For the hook-running calls (`merge`, `merge --ff-only`, `worktree add`, setup commands) the stop waits until the unit ends, at most 120 s / 20 min. This is the part (a) does not solve.
- Not solved: agent completions, config edits, sidebar data and journal reads (A5) are still served only once per pass, because the loop is still stuck in the pass. The agent wake-up in `dispatch.ts` (`agentsReady`) cannot run during the pass. A pass with N review tasks still takes the sum of its calls (Map, "What the map says"); (a) makes the pass interruptible, not shorter.
- A hung call is still killed only at its timeout (120 s / 360 s), but with a process group kill that actually ends it.

### Test strategy

- Unit, `lib.test.ts` and `heartbeat.test.ts` style: a slow fake command (a `node -e` sleeper, or a fake `git` on `PATH`) for a few seconds. Assert: `run()` returns its output; the heartbeat file's mtime advances during the call at the poll cadence; a stop file created 1 s in makes `run()` throw `StopRequested` within about 0.5 s and the child is gone (`kill(pid, 0)` fails), including its grandchild.
- Timeout: a command that outlives `command_timeout_seconds` (set to 1) is killed and throws as today; same error text so existing callers' handling is unchanged.
- Large output and `maxBuffer`, `input` and `env` cases ported from the existing `execFileSync` tests; plus cases specific to the file mechanism: exit code and signal death come out right through the status file, stderr and stdout stay separate, temp files are removed on success, throw, timeout and stop, and a grandchild holding the fds open does not delay completion.
- Integration with a fake pass (as in `pass.test.ts`, `journal-dispatch.test.ts`): a fake `gh` that sleeps; start `dispatch` with a stop file written during the pass; assert the dispatcher exits, no task has a half-written change (task file parses, log line pairs complete), and the next pass resumes the same task without double handling.
- The no-kill rule for `merge`/`worktree add`: a fake `git merge` that sleeps and a stop file; assert the call completes and the stop is honored right after.
- Regression: the whole current suite must pass unchanged (nothing outside `run()` should need an edit).

### Effort

Medium. The temp-file/status-file poll is more than a `spawn` swap: about 400 to 500 changed lines in `lib.ts` (launcher, polling, `maxBuffer` emulation, kill with grace, cleanup) plus a handful of call sites; tests are the larger part, since exit codes, signals and cleanup must match `execFileSync` exactly. Roughly 4 to 6 tasks (a spike that proves the mechanism on the real `git`/`gh` calls comes first): timing and seam; polled `run()` with process-group kill and stop; the bypassing callers; remove the helper; docs and `doctor`. Few risks outside `run()`, which is why it is the cheapest to ship and to roll back (the flag).

## Option (b): async pass, one task at a time, `await` for external calls

Make the pass `async`. Every external call is `await`ed (`spawn` wrapped in a promise), so the event loop runs while a command waits. Tasks are still handled **one after another**: the pass awaits each unit before starting the next, so there is no concurrency between tasks.

### Changes

- `lib.ts`: `run()` becomes `async run()` returning a promise, with the same timeout and process-group kill as in (a); `git()`, `gitOk()`, `pushBranch`, `setApprovedLabel`, `setHoldState`, `syncBaseFromRemote`, `startPoint`, `baseBranch`, `finish` all become async. This is the large step: the Map counts 42 direct sites in 12 functions in `merge.ts` alone plus `ci.ts`, `pass.ts`, `agents/resolver.ts`, `agents/provenance.ts`, `agents/builder.ts`, `agents/repocmds.ts`, `human.ts`, `selfupdate.ts`. `async` spreads to every caller, up to `pass()` and `guardedPass` (in `dispatch.ts`).
- `pass.ts`: `passBody` steps become `await` in the same order, no `Promise.all`. `merge.ts` functions (`mergeApproved`, `landPr`, `syncBranch`, `syncPr`, `resolveNow`, `prSignals`, `guardIdle`) become async with the same call order. `ci.ts` `readView`/`fetchView` async, `viewCache` kept.
- `dispatch.ts`: the loop `await`s `pass()`. A concurrent **watcher** (timer + `fs.watch`, which now can run during a pass) beats the heartbeat, notes the stop file, and sets a flag. Between units (per task, per step) the pass checks the flag and returns; the in-flight child is killed on stop under the same safe-point rule as (a). `withHeartbeat` and its helper process (A11) go away.
- Rules for what may run at an `await` (the A6 check): the watcher may only (i) write the heartbeat, (ii) set the stop flag, (iii) answer read-only sidebar/status queries from a copy; it never writes task files, never touches git, never reads or clears `viewCache`/`timeoutCache`/snapshot sink. All module-level state (A6) is touched by the pass alone.
- Responsiveness depends on conversion order: while any not-yet-converted synchronous call (the Map's "Also synchronous" sites: `repocmds`, `human`, `selfupdate`, `builder`) blocks, the watcher's timers cannot fire. Those sites must be converted before the heartbeat helper process (A11) can be removed, and the stop latency claim does not hold for them until then.
- Order of work: (1) timing and the seam; (2) make leaf helpers async and keep each caller correct with `await` at the same position; (3) convert files from the leaves up (`lib.ts`, `ci.ts`, `agents/provenance.ts`, `agents/resolver.ts`, `agents/repocmds.ts`, `human.ts`, `selfupdate.ts`, `agents/builder.ts`, `merge.ts`, `pass.ts`), each conversion keeping the old order; (4) the watcher in `dispatch.ts`, and only then delete `withHeartbeat` and its helper process; (5) optional: serve agent completions and journal reads during a pass (not in the first step, see risk).
- Test impact: every test that calls a converted function synchronously now `await`s it. That is a large, mechanical edit across the suite (`merge.test.ts`, `pass.test.ts`, `ci-triage.test.ts`, `push-branch.test.ts`, `fresh-base.test.ts`, ...).

### Risk to task state

Medium, and concentrated in what `await` lets through. Within one pass, with no `Promise.all`, A1 to A5, A7 to A10 keep holding **provided nothing else in the process acts at an `await`**. The risks are:
- **Double handling**: if the watcher or a second trigger starts a second pass or a collection while a pass is mid-`await` (for example an agent-finished wake-up calling `pass()` again). Guard: a single `passRunning` flag; wake-ups only set a "run again soon" bit.
- **Half-written files**: task-file read-modify-write (A4) is synchronous today (`readFileSync`/`writeFileSync`). If `setFields`/`appendLog` ever become async (they should not), two awaits could interleave. Rule: keep file I/O synchronous; only external commands are async.
- **A6 module state**: `viewCache` on/off, `timeoutCache`, snapshot sink, `lastBeat`/`beatEnabled` are shared; with a single flow they are safe, but the watcher beats concurrently, so `lastBeat` becomes shared between two flows. Keep the heartbeat variables owned by the watcher only.
- **A3, A7 check-then-act**: the window between check and act does not grow (the same calls), but it now contains yielded ticks in which the watcher runs; harmless under the rule above.
- **A8**: a half-merged worktree (`MERGE_HEAD`) across the await between `git merge` failing and `spawnClaude`: only the pass can look at it, so safe; a stop at that point must finish the unit.
- **Conversion risk**: a missed `await` (a promise treated as a value; a floating promise whose failure is unhandled). It type-checks poorly in places (`git()` returning `Promise<string>` used as a string is a type error, but `if (gitOk(...))` is truthy for any promise and compiles). Mitigation: `@typescript-eslint/no-floating-promises` and `no-misused-promises`, if the linter supports them (the repo uses `.oxlintrc.json`; check), plus `strict` tests.

### What it does for the Map's can-hang calls

- Heartbeat, stop request: served by the watcher during any call once the "Also synchronous" sites are converted (until then the helper process stays), then with no helper process; a stop is seen within about 0.2 s everywhere and honors the safe-point rule, as in (a).
- Agent completions, config edits and the sidebar data: **can be served during a long call** (the one thing (a) cannot do), but only if step (5) is built, and that is where the A2, A5 and A9 risks come back (a completion observed mid-pass must not change a task the pass snapshot already holds). Recommended first step: serve only the heartbeat and stop, defer the rest to the next pass, as today. Then (b) equals (a) on responsiveness, at a larger cost.
- A pass is still the sum of its calls: one task at a time means no throughput gain, by design (responsiveness wins).
- The hook-running calls (`merge`, `worktree add`, setup commands) are awaited, so the loop stays alive and beats; killing them on stop follows the same safe-point rule.

### Test strategy

- Seam: replace `run()` with a fake runner returning a controllable promise (resolve, reject, never resolve until told), which makes ordering tests deterministic without real timers.
- Slow fake command: a fake `git`/`gh` on `PATH` sleeping several seconds; assert the heartbeat file advances during it and the event loop is alive (a probe timer fires every 100 ms while the command runs; the maximum gap is bounded).
- Stop request: write the stop file mid-command; assert the child is killed, the pass returns at the next safe point, the dispatcher exits, no task file is partial, and the next start continues without double handling (same assertions as in (a), so the two options share a test suite).
- Order and no-concurrency: a recording fake that logs call start and end; assert no two commands overlap and the order equals the pre-conversion order for a fixed scenario (golden sequence taken before the change). This is the main guard against accidental interleaving.
- Reentrancy: trigger a second wake-up (agent-finished event) during a slow command; assert only one pass runs and a follow-up pass is scheduled.
- A6: assert `viewCache` is cleared after `pass()` ends on both a normal exit and a stop.
- The converted suite (all existing tests, awaited) must pass.

### Effort

Large. One conversion touching essentially every file that runs `git` or `gh`, and the test suite, in a number of small steps that each leave the code working: about 8 to 12 tasks (seam and timing; `lib.ts` leaves; `ci.ts`; `agents/*`; `merge.ts` in two or three parts; `pass.ts`; watcher and stop; lint rules; docs). Rollback is harder than (a) because async spreads through the signatures; the conversion is not behind a flag. It is a stepping stone for (c), which is outside this document.

## Side by side (a) and (b)

| | (a) spawn + poll, sync pass | (b) async pass, one task at a time |
|---|---|---|
| Heartbeat during a slow call | yes, every poll, no helper | yes, from the watcher, no helper |
| Stop request during a slow call | about 0.2 s for network calls; waits for the unit on hook-running calls | same rule, about 0.2 s |
| Agent completions, config, sidebar during a call | no (next pass) | possible, but only with step (5) and its risks |
| Process-group kill of hung hooks | yes | yes |
| Risk to task state | lowest: order and snapshot unchanged | medium: guards against reentrancy, missed `await` |
| Files touched | `lib.ts` and about 5 call sites | nearly every file that runs a command, plus the tests |
| Effort | medium, 4 to 6 tasks, behind a flag | large, 8 to 12 tasks, no flag |
| Unlocks (c) | no | yes |

Both give the same heartbeat and stop behaviour first; the difference is whether the loop also serves other work during a pass (b only, later), at a higher price. The comparison with (c) and the recommendation are in ASY-0004.
