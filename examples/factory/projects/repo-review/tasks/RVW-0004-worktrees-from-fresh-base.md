---
status: todo
repo: .
depends_on: [RVW-0001]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/lib.ts, packages/sf/test/]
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
