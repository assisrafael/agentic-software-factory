---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/view.ts, packages/sf/src/mem.ts, packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts, packages/sf/test/view.test.ts, packages/sf/hooks/register.test.tsx]
started: 2026-12-06 16:22
updated: 2026-12-06 16:39
branch: task/SBUX-0030-status-line-memory-and-cpu-used-and-available
base_sha: 2dde39b2973738e2a9c1b30603fddaec240bd9d9
pr: https://github.com/assisrafael/agentic-software-factory/pull/243
ci_seen: 751d0d6f05f7ea178dceea66172f3cce3a89b064
ci_state: green
review_verdict: approved
reviewed_sha: b5e739526a5cf5662c06fbb7cf547e74f7276cfb
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Status line: memory and CPU used and available

## Goal
A person sees from the status line whether the machine is running out of memory or CPU, without leaving the session or running a command. This matters because agents are Claude Code processes and the dispatcher holds new ones when memory is low.

## Details
- The status line shows memory used out of the total (`mem 0.8/2.9 GB`) and CPU load against the CPUs available (`cpu 1.2/3`), next to the plan usage already shown there.
- The numbers are those of the box the factory runs in, including a container's own limit, not the host's.
- They refresh with the sidebar's normal refresh.
- Colour: yellow when free memory is below the dispatcher's own hold threshold (the point where it stops starting new agents), red when below half of it; CPU turns yellow when the load is above the number of CPUs.
- Read only. Out of scope: history, charts and stopping agents from here.

## Acceptance criteria
- The status line shows `mem used/total` and `cpu load/cpus` with plausible values for the machine, in a container as well as on a normal host.
- Starting a memory-heavy command makes the memory figure rise within a few refreshes.
- With free memory below the hold threshold the memory part is yellow, and the sidebar and `status` already say new agents are held.
- If the figures cannot be read, the status line shows the rest and leaves them out; it never shows an error.

## Implementation notes
`src/mem.ts` already reads memory for the hold rule (FHD-0028): reuse it and add the CPU load; add a `box` field to the view JSON in `src/view.ts` and to `types/index.d.ts` (change the atom's `shape` tag in `hooks/register.tsx` when `DispatcherView` changes). The status line is written by `showUsage` in `hooks/register.tsx`. In a container the limits are in `/sys/fs/cgroup/memory.max`, `memory.current` and `cpu.max`; `/proc/meminfo` shows the host's. Run the mod's tests with `claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types` (the host runs every test file under a folder; see the Sidebar mod tests step in `.github/workflows/ci.yml`). A render that the host rejects shows as an empty sidebar and in that run as `ui.render hook was skipped`: `Button` takes `plain` only as `true` or absent, the text field is `Input` (`onInput`), and command names allow letters, digits, `_` and `-` only.

## Log

- 2026-12-06 16:02 dispatcher started builder in <worktree>
- 2026-12-06 16:19 decision: Colour in the status line uses ANSI SGR codes (33 yellow, 31 red) since the acceptance criteria ask for colour; the old plain-text usage line is unchanged. Free memory = total - used (cgroup limit when below host total), threshold = dispatcher.min_free_mb carried in view.box.minFreeMb.
- 2026-12-06 16:19 assumption: CPU limit comes from cgroup v2 cpu.max quota when set, else the host CPU count; load is the 1-minute loadavg.
- 2026-12-06 16:19 dispatcher pushed task/SBUX-0030-status-line-memory-and-cpu-used-and-available and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/243
- 2026-12-06 16:22 dispatcher started reviewer for c8231ab
- 2026-12-06 16:22 Checked: view JSON carries box through the poll (spread of JSON.parse), unreadable box gives no figures and no error, plain text when healthy, ANSI colour via status line, dist rebuilt, shape tag bumped, scope limited to the task's touches (plus view-build.ts and hooks/shared.ts, reasonable). CI green on this tip; not re-run. Only the cgroup used-memory definition blocks.
- 2026-12-06 16:22 review requested changes, sent back for rework round 1 of 2
- 2026-12-06 16:22 dispatcher started builder in <worktree>
- 2026-12-06 16:34 decision: Cgroup used = memory.current minus memory.stat inactive_file (v1: usage_in_bytes minus total_inactive_file), as docker stats does; boxMemMb/boxCpus take injectable paths so the cgroup branches are tested with fixtures.
- 2026-12-06 16:36 dispatcher started reviewer for 751d0d6
- 2026-12-06 16:37 Round 1 must-fix addressed: cgroup used = memory.current minus inactive_file (v1: usage minus total_inactive_file), covered by fixture tests for v2, v1, 'max' fallback and cpu.max; loadavg limitation commented. Criteria met: mem used/total and cpu load/cpus shown, yellow/red per hold threshold, cpu yellow above CPUs, unreadable box leaves figures out with no error. No new blocking commands; scope within touches (plus view-build.ts, shared.ts, dist). CI green on this tip; not re-run.
- 2026-12-06 16:37 review approved (round 2), merging
- 2026-12-06 16:37 PR https://github.com/assisrafael/agentic-software-factory/pull/243 labeled approved
- 2026-12-06 16:37 merged main cleanly and pushed task/SBUX-0030-status-line-memory-and-cpu-used-and-available to PR https://github.com/assisrafael/agentic-software-factory/pull/243; no file changed on both sides, so the approval carries over
- 2026-12-06 16:39 PR https://github.com/assisrafael/agentic-software-factory/pull/243 (approved) merged into main on GitHub
- 2026-12-06 16:39 done: PR merged by the dispatcher
- 2026-12-06 16:39 removed worktree <worktree>

## Result

Fixed the must-fix: cgroup used memory now excludes inactive file cache (v2 and v1), so the status line colour tracks the dispatcher's MemAvailable hold. Added fixture tests for cgroup v2, v1, 'max' fallback and cpu.max (paths injectable). Nit: commented that loadavg is the host's. Not done: shared hold/colour definition, import order. pnpm test: 800 pass, 0 fail (one earlier run had a transient git-SHA flake in an unrelated test; rerun clean). dist rebuilt by the commit hook.

## Review

### Round 1 (2026-12-06 16:22) - reviewer run 7cdcc424

- **must-fix** `packages/sf/src/mem.ts:36` In a container with a memory limit, used = cgroup memory.current (or v1 memory.usage_in_bytes). That figure includes reclaimable page cache; on this box memory.current is 2.15 GB while memory.stat inactive_file is 0.74 GB and file is 1.26 GB. Heavy builds and git work fill the cache up to the limit, so the status line goes yellow/red (free < min_free_mb) while the dispatcher, which holds on MemAvailable, is not holding. This breaks the criterion that yellow matches the hold state and that figures are plausible in a container. Fix: subtract inactive_file from memory.stat (as docker stats does) when computing used, and add a test for the cgroup branch with fixture files (the branch has no test at all).

- **nit** `packages/sf/src/mem.ts:56` load is os.loadavg()[0], which is the host's load in a container, while cpus can be the cgroup quota (cpu.max). The cpu load/cpus ratio can therefore compare host load with the container's CPUs. The Details say the numbers are the box's own, not the host's; worth a comment or a note, since no per-container load exists.

- **nit** `packages/sf/test/mem.test.ts:5` Tests read the real machine and return early when readBox is null, so they pass on any value and cover none of the cgroup v1/v2 parsing, the 'max' handling or the host-vs-limit choice. Inject file paths or a reader so those branches are tested.

- **nit** `packages/sf/hooks/register.tsx:7` The import list puts boxLine last, out of the existing order; trivial. Also boxLine duplicates the free-memory rule that the dispatcher applies in readMemAvailableMb/memoryHold (src/agents/run.ts) with a different source of 'free'; a shared definition would keep the colour and the hold in step.

**Verdict: changes_requested** (c8231ab)

### Round 2 (2026-12-06 16:37) - reviewer run 1f204e7e

- **nit** `packages/sf/test/mem.test.ts:15` Imports (fs, os, path) sit mid-file after the first tests; move them to the top with the others. The first two tests still read the real machine and return early on null, so they assert little; the fixture tests below cover the branches.

- **nit** `packages/sf/hooks/shared.ts:200` boxLine still restates the hold rule (free < min_free_mb) with free = total - used, while the dispatcher holds on MemAvailable; the two now agree in practice because cgroup used excludes inactive file, but a shared definition would keep them in step. Also import order in register.tsx (boxLine last). Not blocking.

**Verdict: approved** (751d0d6)
