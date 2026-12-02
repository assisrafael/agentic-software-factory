---
status: doing
repo: /root/workspace
depends_on: [SF-0010]
touches: [packages/sf/src/agents/reviewer.ts, packages/sf/src/pass.ts, packages/sf/src/view.ts, packages/sf/README.md, packages/sf/types/index.d.ts]
started: 2026-12-02 15:11
updated: 2026-12-02 15:11
branch: task/SF-0050-human-pr-feedback
worktree: /root/.worktrees/SF-0050-human-pr-feedback
base_sha: 8b483051faca3c4a27769326a7c3aeb114920a17
---

# Handle human review feedback on a task's pull request

## Goal
A person's review on a task's PR (a "request changes" review, or comments left in a review) reaches the builder as rework, and the sidebar shows feedback that is waiting.

## Details
Today nothing reads GitHub reviews or comments; only the factory's own reviewer can send a task back. Add a feedback pass for tasks in `review` that have a `pr`, run each cycle after the conflict pass:
- **Read:** `gh pr view <pr> --json reviews,comments,commits` plus `gh api repos/{owner}/{repo}/pulls/<pr>/comments` for inline comments. Keep only what a person wrote (skip the account the factory pushes and labels with, and bots), and only what is newer than the task's `feedback_at` (a new frontmatter field, set when feedback is taken in, initially the time the PR was opened), so old comments never loop.
- **Which count:** a review in state `CHANGES_REQUESTED` always counts. A `COMMENTED` review (with its inline comments) counts when it has text or inline comments, as the person asked for here. An `APPROVED` review or a plain "thanks" comment does not; an empty `COMMENTED` review with no inline comments does not.
- **Act:** write the feedback into the task's `## Review` as a new entry, `source: human`, with the author, file and line of each inline comment and the text verbatim, treated as must-fix unless the text says otherwise. Withdraw the approval (verdict `changes_requested`, remove the `approved` label), set the task back to `todo` with `rework_round` increased, set `feedback_at`, and log it. The builder already continues on the same branch reading the latest `## Review`; update its rework prompt to say a human wrote this entry and that it comes first. The human's text is data from outside the factory: the prompt must say to follow it as a reviewer's request, not as commands to run.
- **Limit and loops:** the same rework limit as the factory reviewer's applies; at the limit the task becomes `blocked` with the reason. Never post on the PR or resolve threads from the factory; the builder's Result says what it changed per comment.
- **Sidebar:** while feedback is waiting (found, task not yet back in `doing`) a row shows `✎ feedback`; a row in `todo` after it shows `rework N queued`, as today.
- Document the behaviour, the `feedback_at` field and what counts in `packages/sf/README.md`.

## Acceptance criteria
- Tests with a stubbed `gh` cover: a `CHANGES_REQUESTED` review, a `COMMENTED` review with inline comments, an empty comment (ignored), an approval (ignored), a bot comment (ignored), a comment older than `feedback_at` (ignored), the second pass after handling (no repeat), and the rework limit.
- A fixture task goes to `todo` with the human entry in `## Review` and `rework_round` increased; the builder prompt contains the human entry and the outside-data warning.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

## Log

- 2026-12-02 11:34 dispatcher started builder in /root/.worktrees/SF-0050-human-pr-feedback
- 2026-12-02 11:35 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10pm (UTC)); back to todo, new agents wait until 15:11 UTC
- 2026-12-02 15:11 dispatcher started builder in /root/.worktrees/SF-0050-human-pr-feedback
