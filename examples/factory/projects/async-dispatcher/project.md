---
id: ASY
status: active
priority: high
repos: [.]
merge: auto
change: 
---

# async-dispatcher

## Goal
A written, reviewed design (and the first safe steps) for a dispatcher whose loop stays responsive while `git`, `gh` and build commands run: the heartbeat, stop requests, agent completions and the sidebar are served within seconds even when a command takes minutes, and no task is handled twice or half-written. The project ends with a decision recorded in `project.md`, then the follow-up tasks for the chosen steps.

## Non-goals
- Any change to the task file format, the journal protocol or the agents' CLIs.
- Rewriting the engine in another language or process model (a separate daemon, a database).
- Work already planned in FHD: the heartbeat inside `run()` (FHD-0005), self-update without drain (FHD-0026), the cheaper sidebar poll (FHD-0032).

## Milestones
1. **Measure and map.** Starts only once FHD-0026 and FHD-0032 are done, so the numbers describe the loop as it will stay (FHD-0005, the heartbeat inside `run()`, is already merged). Where a pass spends its time and where it blocks: the synchronous calls in `lib.ts` (`run`, `git`, `execFileSync`), `merge.ts` (about 30 call sites), `ci.ts`, `agents/resolver.ts` and `agents/provenance.ts`; which calls are slow or can hang; what in `pass.ts` and `merge.ts` relies on nothing else running during a pass. Output: a short map and the numbers (pass duration, longest command, time without a heartbeat) taken from the dispatcher log. No dependency.
2. **Options and decision.** Compare at least: (a) keep the synchronous pass and run every external command through `spawn` with a short poll that beats the heartbeat and honors the stop file; (b) an async pass, one task at a time, with `await` for external calls and no concurrency between tasks; (c) an async pass with concurrent per-task work and a per-task lock. For each: what changes, the risk to task state, the test strategy, the effort. Pick one; record it under Decisions. Depends on 1.
3. **First step.** The smallest change that delivers the decision's main gain, with tests that show the loop answering a stop request and the heartbeat during a slow fake command. Depends on 2; planned as tasks only after the decision is recorded, through `/sf:project:plan ASY` (a `## Change`).

## Repos and stack
This repository: TypeScript in `packages/sf/src` (`dispatch.ts`, `pass.ts`, `merge.ts`, `ci.ts`, `lib.ts`, `agents/`), tests under `packages/sf/test`, Node's `child_process`. Milestones 1 and 2 produce documents only, in this project's folder (`measurements.md`, `design.md`), with no engine code changes.

## Decisions
- Separate from `factory-hardening` (FHD): the user wants the 37 FHD tasks not to wait on it, and FHD-0005 stays as it is.
- Plan first, code second: the loop and the pass assume nothing else runs while a pass works (a guess from reading `dispatch.ts` and `pass.ts`, to be confirmed in milestone 1), so the choice of approach needs a recorded decision before any engine change.
- `merge: auto`: chosen by the user (the draft had `manual` as a guess). The dispatcher merges reviewed ASY PRs itself, except those touching the default `merge.protected_paths`. `priority: high` stays an assumption.
- The planner writes only milestones 1 and 2 as tasks. Milestone 3 is planned later as a `## Change`, after the decision.
- Design documents live in `projects/async-dispatcher/`, like the FHD report: chosen by the user. They are not a human-only path, so they land without owner review.
- Responsiveness wins when options conflict (heartbeat, stop requests and agent completions served within seconds during a slow command; lowest risk to task state): chosen by the user. Throughput and sidebar latency are secondary. (Throughput is no longer secondary: see the 2026-12-05 decisions below.)
- Milestone 1 waits for FHD-0026 (self-update without drain) and FHD-0032 (cheaper polling): chosen by the user, so the measurements describe the final loop. In task terms: `depends_on: [FHD-0026, FHD-0032]` on the measuring task.
- 2026-12-05, direction chosen by the user (ASY-0005): option (a), polling inside a synchronous pass, is rejected because it makes a pass interruptible but not shorter, and throughput matters. The dispatcher moves to non-blocking external commands run in parallel where order does not matter, with ordered queues where it does. The pass length grows with the number of tasks and projects (about 2 to 3 s of `gh` calls per task with an open PR, measured by ASY-0006), and the agent slot limit (`max_parallel_workers`, memory) is a setting of the current machine, so the design must not depend on it.
- 2026-12-05, order before parallelism: the queues come first (FHD-0046: per repo, one ordered queue for landing, syncing and conflict resolution, by task priority then oldest approval, only the head acts), so that when commands run in parallel the ones that must be serial already are. Per-task work with no order between tasks (status and label updates, pushes, CI reads, PR views) runs free, in parallel, under a per-lane cap set in config.
- 2026-12-05, the dispatcher's main thread is never blocked: heartbeat, stop requests, agent completions and the sidebar are served while commands run. This covers every external command (`git`, `gh`, setup commands, builds), not only `gh`. Until the conversion is done, new code goes through the one runner (`run()` in `lib.ts`) and adds no blocking call outside it (FHD task and rule in the builder and reviewer rules).
- 2026-12-05, order of milestone 3: (1) ordered landing queue (FHD-0046, synchronous, deciding the head separately from running its commands); (2) async conversion of the pass, one task at a time, same order and same results, task-file writes stay synchronous and single-writer; (3) free per-task lanes with a cap, landing stays serial. Each step keeps a flag or a cap of 1 as a rollback. ASY-0007 (gap between a free slot and the next start) sizes the caps and checks the result, and does not gate the decision.
- Queues by kind of work was the user's design, preferred over per-task locks: the order that matters is between tasks of the same kind, not between all tasks.

## Open questions
- [x] Where the design documents live: decided, see Decisions.
- [x] Which gain wins on conflict: decided, see Decisions.

## Change 2026-12-05: Non-blocking commands, ordered landing and parallel lanes

### Goal
The dispatcher never blocks its main thread on an external command, and independent per-task work runs in parallel while the work whose order matters stays in order. Observable: during a command that takes minutes, the heartbeat, stop requests, agent completions and the sidebar are still served within seconds; a slow `gh` call for one task no longer delays another task; approved PRs of a repo still land one at a time in priority order; and no task is handled twice or left half-written. Pass length no longer grows with the number of tasks and projects. The numbers come from the waits report (ASY-0006, ASY-0007).

### Non-goals
- Any change to the task file format, the journal protocol or the agents' CLIs (as in the project).
- Making task-file reads and writes asynchronous: they stay synchronous and single-writer.
- Landing PRs in parallel: landing, syncing and conflict resolution stay serial per repo, in queue order.
- Changing the number of agents that run at once (`max_parallel_workers`) or how agents are scheduled.
- A flag that keeps the old synchronous path (see Decisions).

### Milestones
4. **Ordered landing queue.** Per repo, one queue of approved PRs, by task priority then oldest approval; only the head syncs, resolves conflicts and lands. Delivered by FHD-0046 (already filed in factory-hardening), which decides the head separately from running its commands. This milestone is a dependency: no ASY task rebuilds it. Depends on nothing here.
5. **Non-blocking conversion, one task at a time.** Every external command (git, gh, setup commands, builds, the call sites that bypass the runner today) is awaited, so the loop stays alive during a slow command; the heartbeat helper process goes away; the stop file and agent completions are seen while a command runs, and a stop ends the pass at a safe point. Same order of commands and same results as before after every step; a recorded-order test guards this, and lint rules catch a promise that is not awaited. Depends on milestone 4, so the queue order is in place before commands overlap in time.
6. **Parallel lanes with two caps.** Per-task work with no order between tasks (status and label updates, pushes, CI reads, PR views, fetches) runs in parallel: network calls under a cap that defaults to 4, heavy local commands (setup commands, builds, hook-running merges) under a cap that defaults to 1, both set in `config.yml`. Landing stays serial in queue order. A task never has two units of work running at once. Depends on milestone 5. ASY-0007's numbers size the caps and check the result.

### Repos and stack
This repository: TypeScript in `packages/sf/src` (`lib.ts` with `run()` as the single runner, `pass.ts`, `merge.ts`, `ci.ts`, `dispatch.ts`, `agents/`, `human.ts`, `selfupdate.ts`), tests under `packages/sf/test`, Node's `child_process`. Config keys are added to the defaults and to `config.example.yml`. The lint rules for unawaited promises go into `.oxlintrc.json`, a protected path: that PR is merged by the owner.

### Decisions
- Direction (ASY-0005, 2026-12-05): the project-level Decisions record why polling inside a synchronous pass (option a) is rejected, why order comes before parallelism and why the main thread is never blocked.
- The planner writes milestones 5 and 6 as tasks; milestone 4 is FHD-0046: the user chose to plan the conversion and the lanes now, in order, instead of planning the lanes after the conversion.
- Two caps instead of one: the user chose network calls (default 4) apart from heavy local commands (default 1), because the first are light and wait on the network and the second use CPU and memory (ENOMEM has failed passes); both are config values, so a bigger machine raises them.
- Step by step, no flag: the user chose to convert one file per task from the lowest level up, each step leaving the dispatcher behaving as before, over a config switch that keeps both paths, because the switch means duplicate code and async spreads through signatures. Rollback is reverting that task's PR.
- Task-file writes stay synchronous: one writer and no interleaving of a task's read-modify-write.
- Landing, syncing and conflict resolution per repo run only for the head of the queue (FHD-0046), under the main-checkout rule, so a stale base tip never decides a sync.
- A stop ends the pass at a safe point: never between a task's field update and its log line, nor between a merge that left `MERGE_HEAD` and the resolver start; the unit finishes, then the pass stops.
- Merge: the project's `merge: auto` applies; the PR that adds lint rules touches `.oxlintrc.json` and so waits for the owner.

### Open questions

## History
- 2026-12-05 01:33 status: planning
- 2026-12-05 01:33 planner started
- 2026-12-05 01:34 planner wrote 5 task(s) (ASY-0001-map-blocking-calls-and-pass-assumptions .. ASY-0005-decide-the-option-and-record-it-under-decisions); project paused: inspect the tasks, then `project resume ASY`
- 2026-12-05 01:35 status: active
- 2026-12-05 16:47 change approved
- 2026-12-05 16:48 planner started
- 2026-12-05 16:50 planner wrote 17 task(s) (ASY-0008-recorded-order-test-the-sequence-of-external-com .. ASY-0024-report-pass-length-and-waits-before-and-after-th); project paused: inspect the tasks, then `project resume ASY`
- 2026-12-05 16:50 status: active
