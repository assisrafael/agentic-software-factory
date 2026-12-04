---
status: done
repo: .
depends_on: [RVW-0001]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/lib.ts, packages/sf/test/]
started: 2026-12-03 17:19
updated: 2026-12-03 17:24
pr: https://github.com/assisrafael/agentic-software-factory/pull/78
branch: task/RVW-0004-worktrees-from-fresh-base
base_sha: 894f8a2e674ea759bfedd11246e2002dbceb994d
ci_state: green
review_verdict: approved
reviewed_sha: 2aa63086412a337b0eb95c55721828d9632a08e7
---

# New task worktrees start from the up-to-date remote base

## Goal
A task never starts from a stale base just because the local base branch could not be fast-forwarded.

## Details
Review finding: `startBuilder` creates the branch with `git worktree add -b <branch> <wt> <base>` using the local base branch and no `git fetch`. When the post-merge sync of the local base fails (dirty checkout), the next tasks start from an old `base_sha` and then conflict or fail CI (SF-0049 started from a commit three merges old).

- Before creating a worktree, `git fetch origin <base>` (with the command timeout) and branch from `origin/<base>` when it exists and is ahead of the local base; fall back to the local base without a remote.
- Record the real starting commit as `base_sha`.
- A fetch failure is logged once and the local base is used.

## Acceptance criteria
- A test with a remote ahead of the local base creates the worktree from the remote tip and records it as `base_sha`.
- Without a remote the behavior is unchanged.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:19 dispatcher started builder in <worktree>
- 2026-12-03 17:40 builder: opened PR #78; assumption: a remote that is behind or diverged from the local base is ignored
- 2026-12-03 17:22 dispatcher started reviewer for 2aa6308
- 2026-12-03 17:23 review approved (round 1), waiting for your merge
- 2026-12-03 17:23 PR https://github.com/assisrafael/agentic-software-factory/pull/78 labeled approved
- 2026-12-03 17:24 PR https://github.com/assisrafael/agentic-software-factory/pull/78 (approved) merged into main on GitHub
- 2026-12-03 17:24 done: PR merged by the dispatcher
- 2026-12-03 17:24 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:22) - approved

Checks run on tip 2aa6308: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (298 pass, 0 fail), `pnpm smoke` and `pnpm build:check` all exit 0; `dist/` is committed and current; no mode changes, `git status` clean.

Acceptance criteria: met. `packages/sf/test/fresh-base.test.ts` covers a remote ahead (worktree HEAD and `base_sha` equal the remote tip), no remote (unchanged), a remote not ahead, and a fetch failure (logged once, local base used). The fetch goes through `git()`/`run()`, so the command timeout applies. `base_sha` is now taken from the real starting ref.

- nit: `packages/sf/src/lib.ts:289`: the `cfg` parameter of `startPoint` is never used. Drop it or use it (for example, to read a setting) so the signature does not suggest otherwise.
- nit: `packages/sf/src/lib.ts:298`: `String(errMessage(e))` wraps a value that is already a string. The same pattern exists in `syncBaseFromRemote`, so this is only a consistency note.
- nit: `packages/sf/src/agents/builder.ts:~143`: `startPoint` runs only when the branch does not exist yet. A resumed task with an existing branch is not moved, which is correct. The builder's assumption that a behind or diverged remote is ignored is reasonable, but the code comment says "strictly ahead" without saying the diverged case is deliberate; consider one more phrase.
