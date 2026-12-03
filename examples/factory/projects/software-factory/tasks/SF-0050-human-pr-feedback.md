---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/22
repo: .
depends_on: [SF-0010]
touches: [packages/sf/src/agents/reviewer.ts, packages/sf/src/pass.ts, packages/sf/src/view.ts, packages/sf/README.md, packages/sf/types/index.d.ts]
started: 2026-12-02 15:13
updated: 2026-12-02 16:14
branch: task/SF-0050-human-pr-feedback
base_sha: 8b483051faca3c4a27769326a7c3aeb114920a17
review_verdict: approved
reviewed_sha: 908744a39fc9f0bd3f5166b01a5a47d8c78081f3
rework_round: 1
rework_reason: review
conflict_round: 1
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

- 2026-12-02 11:34 dispatcher started builder in <worktree>
- 2026-12-02 11:35 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10pm (UTC)); back to todo, new agents wait until 15:11 UTC
- 2026-12-02 15:11 dispatcher started builder in <worktree>
- 2026-12-02 15:12 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/22; typecheck, 86 tests and build pass
- 2026-12-02 15:12 assumption: factory account from `gh api user`; feedback_at defaults to the PR's createdAt; plain issue comments outside a review are ignored; `✎ feedback` shows on todo rows with rework_reason human
- 2026-12-02 15:12 dispatcher started reviewer for f04e633
- 2026-12-02 15:13 review requested changes, sent back for rework round 1 of 2
- 2026-12-02 15:13 dispatcher started builder in <worktree>
- 2026-12-02 15:30 rework 1: reviews and inline comments now both read via REST (numeric ids join), --paginate --slurp flattened, test stub uses realistic shapes; pushed d39a3b4. Not done: the `touches` nit (frontmatter field outside what a builder may edit)
- 2026-12-02 15:14 dispatcher started reviewer for d39a3b4
- 2026-12-02 15:14 review approved (round 2), waiting for your merge
- 2026-12-02 15:14 PR https://github.com/assisrafael/agentic-software-factory/pull/22 labeled approved
- 2026-12-02 16:12 PR https://github.com/assisrafael/agentic-software-factory/pull/22 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:12 merging the base branch conflicted in packages/sf/dist/dispatch.mjs; started a resolver (round 1 of 5)

- 2026-12-02 resolver: only packages/sf/dist/dispatch.mjs conflicted (generated bundle); src had merged cleanly, so regenerated dist with `pnpm build` from the merged sources; typecheck and 96 tests pass
- 2026-12-02 16:12 conflicts resolved at 908744a; the new tip gets a new review
- 2026-12-02 16:12 pushed task/SF-0050-human-pr-feedback to PR https://github.com/assisrafael/agentic-software-factory/pull/22
- 2026-12-02 16:12 dispatcher started reviewer for 908744a
- 2026-12-02 16:13 review approved (round 2), waiting for your merge
- 2026-12-02 16:13 PR https://github.com/assisrafael/agentic-software-factory/pull/22 labeled approved
- 2026-12-02 16:14 done: PR merged
- 2026-12-02 16:14 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 15:12) - changes_requested

Checks: `pnpm typecheck` ok, `pnpm test` 86/86 pass, `pnpm build:check` ok (dist matches).

- **must-fix** `packages/sf/src/feedback.ts:35` (selectFeedback): inline comments are joined to reviews by `String(c.pull_request_review_id) === String(r.id)`. In real data `gh pr view --json reviews` gives `id` as a GraphQL node id (`PRR_kwDO...`), while the REST comments endpoint gives a numeric `pull_request_review_id`. They never match, so in production inline comments are never attached: a `COMMENTED` review with no body but inline comments (a stated criterion) is ignored, and a `CHANGES_REQUESTED` review loses its file/line comments. Tests hide this because the stub uses the same `'R1'` on both sides. Fix: join by something both sources have (e.g. fetch reviews via `gh api repos/{owner}/{repo}/pulls/<n>/reviews`, which has numeric ids), or match by author and `submittedAt`/`created_at`; make the test stub use realistic, differing id shapes.
- **must-fix** `packages/sf/src/feedback.ts:92` (readPr): `gh api ... --paginate` prints one JSON array per page; with more than one page (over 30 comments) the output is `[...][...]` and `JSON.parse` throws, so the task logs "could not read feedback" forever. Use `--paginate --slurp` and flatten, or `--jq` to emit one array.
- nit `feedback.ts` `selfLogin` is a module-level cache keyed on nothing (not per repo); fine for one account, but note it.
- nit Task `touches` lists `reviewer.ts`, `view.ts` and `types/index.d.ts`, but the change edits `agents/builder.ts`, `view.mjs` and adds `feedback.ts`; update the list so overlap rules are right.
- nit Sidebar shows `✎ feedback · rework N queued` on the todo row, which matches the task's intent; no test covers the view change.

### Round 2 (2026-12-02 15:14) - approved

Checks: `pnpm typecheck`, `pnpm test` (86/86 pass) and `pnpm build` pass; `git status` clean after build, so `dist/` is committed and current.

- Round 1 must-fixes resolved: reviews and inline comments both come from REST (`pulls/<n>/reviews`, `pulls/<n>/comments`), so the numeric review ids join, and the test stub now uses that shape; `--paginate --slurp` with flattening handles multiple pages.
- nit `packages/sf/README.md` (Human feedback section): says `gh pr view <pr> --json reviews,comments,commits,createdAt`, but the code only reads `createdAt` from `gh pr view` and takes reviews from `gh api .../reviews`. Update the sentence.
- nit `packages/sf/src/feedback.ts:56`: `selfLogin` is cached for the process, not per repo; fine for one account.
- nit Task `touches` still lists `reviewer.ts`, `view.ts` and `types/index.d.ts`; the change edits `agents/builder.ts`, `view.mjs` and adds `feedback.ts`.
- nit No test covers the `✎ feedback · rework N queued` sidebar text.

### Round 2 (2026-12-02 16:12) - approved

Checks at 908744a: `pnpm typecheck` ok, `pnpm test` 96/96 pass, `pnpm build` ok; `git status` clean afterwards, so `dist/` is current.

- Round 1 must-fixes remain resolved (REST reviews join numeric ids, `--paginate --slurp` flattened). Changes since d39a3b4 are only the merge of origin/main (wake.ts, watch, dist); no scope issue.
- nit `packages/sf/README.md` (Human feedback section): still says `gh pr view <pr> --json reviews,comments,commits,createdAt`; the code reads only `createdAt` from `gh pr view` and takes reviews via `gh api .../reviews`. Update the sentence.
- nit `packages/sf/src/feedback.ts`: `selfLogin` is cached per process, not per repo; fine for one account.
- nit Task `touches` lists `reviewer.ts`, `view.ts`, `types/index.d.ts`; the change edits `agents/builder.ts`, `view.mjs` and adds `feedback.ts`.
- nit No test covers the `✎ feedback · rework N queued` sidebar text.
