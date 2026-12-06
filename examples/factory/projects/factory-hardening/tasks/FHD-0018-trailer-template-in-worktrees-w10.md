---
status: done
repo: .
depends_on: [FHD-0016]
touches: [packages/sf/src/lib.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/rules.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 22:45
updated: 2026-12-04 22:54
branch: task/FHD-0018-trailer-template-in-worktrees-w10
base_sha: 7399a6c5a97bfda36b39d6aea43d2240f4bbc4d2
pr: https://github.com/assisrafael/agentic-software-factory/pull/134
ci_seen: 32cb474d38208a5eb10e21892ae22f162fb29b1c
ci_state: green
review_verdict: approved
reviewed_sha: 32cb474d38208a5eb10e21892ae22f162fb29b1c
done_via: merged_by_dispatcher
---

# Trailer template in worktrees (W10)

## Goal
Commits made in a task worktree carry the `Factory-Task` and `Factory-Agent` trailers without the builder typing them. Finding W10.

## Details
The builder adds trailers by hand (long prompt paragraph, `rules.ts:39`); 2 CI failures were the trailer check. Have the engine set up the worktree so every commit gets the trailer block appended as one block at the end, with no blank line between it and any `Co-Authored-By` line (README "Builders" step 3): a worktree-local `prepare-commit-msg` (with `extensions.worktreeConfig` and a worktree-local `core.hooksPath` or `git -c commit.template=...`), not editing the repo's tracked `.githooks`. The existing normaliser stays as the backstop, and `scripts/check-provenance.mjs` must still pass. Shorten the builder prompt accordingly and keep the resolver's merge commit trailers working.

## Acceptance criteria
- A test commits in a created worktree and asserts the trailer block (valid per `check-provenance.mjs`) without the test adding it.
- Prompt text about trailers is shorter and says they are automatic. All repo checks pass.

## Log

- 2026-12-04 22:45 dispatcher started builder in <worktree>
- 2026-12-04 22:48 decision: Hook wraps the repo's own hooks (e.g. .githooks) in a worktree-local hooks dir, since a worktree core.hooksPath would otherwise disable them; Factory-Agent uses doNothing so explicit trailers win; resolver start refreshes the hook with kind=resolver
- 2026-12-04 22:49 dispatcher pushed task/FHD-0018-trailer-template-in-worktrees-w10 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/134
- 2026-12-04 22:51 dispatcher started reviewer for 32cb474
- 2026-12-04 22:53 Ran typecheck, lint, format:check, test (574 pass), build:check: all green, git status clean. Also ran the hook by hand in a scratch repo: worktree-local core.hooksPath set, main checkout's config untouched, repo's own pre-commit still runs, Co-Authored-By ends up in one trailer block. The acceptance criteria are met: the new test commits in a real worktree without adding trailers and validates with check-provenance; prompt text is shorter and says trailers are automatic; normaliser kept; README updated. The diff stays within the task's touches (resolver.ts is a small, needed extension for the resolver's trailers).
- 2026-12-04 22:53 review approved (round 1), merging
- 2026-12-04 22:53 PR https://github.com/assisrafael/agentic-software-factory/pull/134 labeled approved
- 2026-12-04 22:54 PR https://github.com/assisrafael/agentic-software-factory/pull/134 (approved) merged into main on GitHub
- 2026-12-04 22:54 done: PR merged by the dispatcher
- 2026-12-04 22:54 removed worktree <worktree>

## Result

Added src/agents/trailerhook.ts: on worktree create/resume the engine sets extensions.worktreeConfig + worktree-local core.hooksPath to a dir in the worktree git dir with a prepare-commit-msg (git interpret-trailers, one final block with Co-Authored-By) and wrappers delegating to the repo's own hooks; resolver refreshes it with its own Factory-Agent. Prompts shortened (provenanceLine now says trailers are automatic; resolver step 5 is plain git commit --no-edit). Normaliser kept. New test commits in a real worktree (with and without Co-Authored-By) and validates with check-provenance. README updated. typecheck, lint, format:check, test (574), build:check, smoke, install-test all pass; dist rebuilt and committed.

## Review

### Round 1 (2026-12-04 22:53) - reviewer run a25b0762

- **nit** `packages/sf/src/agents/builder.ts:156` installTrailerHook sits outside the try/catch that cleans up after a failed setup. If it throws on a new worktree (for example a git config error), the worktree and branch are left behind and the next start hits 'worktree add' on an existing path. Move it inside the try, or clean up the same way as for setup.

- **nit** `packages/sf/src/agents/trailerhook.ts:47` The repo's own hooks are wrapped by listing the original hooks dir once, at the first install (resume refreshes the wrappers). A hook added to .githooks later is not run until the next resume. Minor and documented by the code comment; no action needed unless it bites.

- **info** The engine's own base-into-branch sync merge (merge.ts:134) now also gets the builder's Factory-Agent/Factory-Task trailers from the hook. Merge commits are exempt from check-provenance, so it is harmless. I checked a conflicting merge finished with 'git commit --no-edit': the trailers land before the '# Conflicts:' comment block and the merge commit is clean.

**Verdict: approved** (32cb474)
