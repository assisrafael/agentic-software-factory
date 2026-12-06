---
status: done
repo: .
depends_on: [FHD-0016]
touches: [packages/sf/src/lib.ts, packages/sf/src/agents/builder.ts, packages/sf/src/pass.ts, packages/sf/config.example.yml, packages/core/src/, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 22:37
updated: 2026-12-04 22:45
branch: task/FHD-0017-per-repo-setup-and-fixups-commands-run-by-the-en
base_sha: eb75c68ba4bcf66f9bfa83a4e55474de100a333b
pr: https://github.com/assisrafael/agentic-software-factory/pull/133
ci_state: green
review_verdict: approved
reviewed_sha: 4071fba6e9a54249b8210148d2ec794e24ab0663
done_via: merged_by_dispatcher
---

# Per-repo setup: and fixups: commands run by the engine (W2, W4, E14)

## Goal
The engine installs dependencies when it creates a worktree and runs declared format/build fixups before it pushes. Findings W2, W4, E14 (install part).

## Details
- `setup:` per repo (config): run when the engine creates a worktree (sample: `pnpm install --frozen-lockfile --prefer-offline`, the report suggests `--offline --prefer-offline` from the shared store). Failure means `start_failed` with the reason. Saves 1-2 builder turns per task and concurrent-install ENOMEM spikes (each worktree has a 169 MB `node_modules`).
- `fixups:` per repo: a list of commands (sample `pnpm format`, `pnpm build`) run by the engine in the worktree after the builder's result and before the push (the hook point of the previous task); changes are committed as `chore: fixups` with the factory trailers. Commands are declared in config, never guessed. A failing fixup is logged and the task goes on to push (CI remains the check) or is blocked, builder's choice documented in README; pick one and say why in a `decision`.
- Both are keyed by repo name (`.` for the workspace); documented with defaults in `config.example.yml`. Do not edit `examples/factory/config.yml` (dispatcher-owned sample).
- 4 of 23 CI send-backs were Format check, 3 were Dist up to date: the fixups should remove those causes.

## Acceptance criteria
- Tests with a fake repo: setup runs once at worktree creation and its failure yields `start_failed`; fixups produce a trailered commit before the push; no fixups configured changes nothing.
- README and `config.example.yml` document the keys. All repo checks pass.

## Log

- 2026-12-04 22:37 dispatcher started builder in <worktree>
- 2026-12-04 22:41 decision: A failing fixup is logged and the push goes on (CI stays the check) rather than blocking, so a flaky formatter never strands a finished task
- 2026-12-04 22:41 assumption: Config parser accepts keys like '.', 'my-app' and quoted keys; setup/fixups commands are killed after 10x command_timeout_seconds
- 2026-12-04 22:41 dispatcher pushed task/FHD-0017-per-repo-setup-and-fixups-commands-run-by-the-en and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/133
- 2026-12-04 22:42 dispatcher started reviewer for 4071fba
- 2026-12-04 22:45 Checked: typecheck, lint, format:check, test (573 pass), build:check, smoke and install-test all pass; git status clean afterwards. Goal, Details and both acceptance criteria are met: setup runs once at worktree creation and its failure removes the worktree and yields start_failed; fixups commit 'chore: fixups' with trailers before the push; nothing configured means no change. The failing-fixup choice (log and push) is documented in README and in a decision. config.example.yml documents both keys, examples/factory/config.yml is untouched, and no out-of-scope edits (dist changes are the build output).
- 2026-12-04 22:45 review approved (round 1), merging
- 2026-12-04 22:45 PR https://github.com/assisrafael/agentic-software-factory/pull/133 labeled approved
- 2026-12-04 22:45 PR https://github.com/assisrafael/agentic-software-factory/pull/133 (approved) merged into main on GitHub
- 2026-12-04 22:45 done: PR merged by the dispatcher
- 2026-12-04 22:45 removed worktree <worktree>

## Result

Added setup: (once per new worktree; failure removes the worktree and gives start_failed) and fixups: (run in beforePush, committed as 'chore: fixups' with factory trailers), keyed by repo name or '.'. New src/agents/repocmds.ts, config types/defaults/parser in core, README and config.example.yml. Tests in test/repocmds.test.ts. typecheck, lint, format:check, test (573), build:check, smoke, install-test all pass.

## Review

### Round 1 (2026-12-04 22:45) - reviewer run 24cdec9b

- **nit** `packages/sf/src/agents/repocmds.ts:77` runFixups stages with 'git add -A', so any stray untracked file the builder left uncommitted (scratch output, logs) is swept into 'chore: fixups' whenever a fixup also changes something. Consider 'git add -u' plus only the paths the fixups touched, or at least document it.

- **nit** `packages/sf/src/pass.ts:321` A failing setup: throws out of startBuilder, so pass.ts calls breakerFailure for it. Three tasks with a broken install command in a row open the circuit breaker and hold every agent for breaker_minutes, although setup failures are repo config problems, not transient infrastructure failures. Not a blocker; worth a follow-up.

- **nit** `packages/sf/src/agents/repocmds.ts:20` setup and fixups run synchronously (execFileSync) inside the dispatcher pass with a 10 x command_timeout_seconds cap (20 min by default per command), so a slow install or build stalls the whole pass, including other tasks' starts and merges. Acceptable for now, but a note in the README would help.

**Verdict: approved** (4071fba)
