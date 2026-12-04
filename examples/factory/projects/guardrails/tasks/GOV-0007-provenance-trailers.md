---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/resolver.ts, scripts/, .github/workflows/ci.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-03 23:56
updated: 2026-12-04 00:21
branch: task/GOV-0007-provenance-trailers
base_sha: b7f03dde69233835cae9407c767b173fcc7c75dd
pr: https://github.com/assisrafael/agentic-software-factory/pull/99
ci_state: green
review_verdict: approved
reviewed_sha: 6dae3a0194b3cd2d9492b69b720b088d9e61ed60
human_merge: .github/workflows/ci.yml
---

# Every commit on a task branch says which task and agent made it

## Goal
Gap 10 of docs/GUARDRAILS.md: provenance is in the commit, not only in `events.jsonl`.

## Details
- The builder and resolver prompts require two trailers on every commit: `Factory-Task: <task name>` and `Factory-Agent: <kind>; model=<model>; effort=<effort>` (the dispatcher fills the values into the prompt).
- A CI step (a small script under `scripts/` with a test) checks, for pull requests from `task/*` branches, that every non-merge commit has `Factory-Task` equal to the branch's task name; other branches are not checked.
- Document it in the README ("Builders") and docs/GUARDRAILS.md.

## Acceptance criteria
- A test of the prompts shows the trailers; a test of the checker covers a commit with, without and with a wrong trailer.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 23:56 dispatcher started builder in <worktree>
- 2026-12-04 00:02 assumption: Checker tests live in packages/sf/test/ (test glob covers packages/* only); unset model/effort render as 'default'; resolver merge commit gets trailers via git commit --trailer; CI checks only Factory-Task, not the agent line; CI checkout uses fetch-depth 0.
- 2026-12-04 00:04 dispatcher started reviewer for 6dae3a0
- 2026-12-04 00:05 Checked: lint, format:check, typecheck, test (421 pass), smoke, build:check, install-test all pass; dist/ current; no mode changes; branch's own commits pass check-provenance. Prompts tested for both trailers (builder and resolver); checker tested with/without/wrong trailer plus merge-skip and non-task branch. Docs (README Builders, GUARDRAILS gap 10) updated.
- 2026-12-04 00:05 review approved (round 1), waiting for your merge
- 2026-12-04 00:05 PR https://github.com/assisrafael/agentic-software-factory/pull/99 labeled approved
- 2026-12-04 00:05 touches protected path(s) .github/workflows/ci.yml; not merged by the dispatcher, a person must merge it (PR labeled needs-human-merge)
- 2026-12-04 00:21 done: PR merged
- 2026-12-04 00:21 removed worktree <worktree>

## Result

Builder and resolver prompts now require Factory-Task and Factory-Agent trailers. scripts/check-provenance.mjs plus a CI step reject task/* PRs with a non-merge commit lacking the right Factory-Task. README and GUARDRAILS gap 10 updated, dist rebuilt. Tests cover the prompts and the checker (with, without, wrong trailer). lint, format:check, typecheck, test (421 pass), smoke, build:check and install-test pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/99

## Review

### Round 1 (2026-12-04 00:05) - reviewer run 644c1c74

- **nit** `scripts/check-provenance.mjs:17` taskTrailers only reads the last paragraph. A commit whose message has the Factory trailers followed by another trailer paragraph (e.g. a Co-Authored-By block appended by a tool's attribution default) fails CI with 'missing trailer' although the trailers are present. The prompt says the trailers must be last, so this is a clear, fixable failure, but accepting a Factory-Task trailer in any trailing trailer-like paragraph would be more forgiving.

- **nit** `scripts/check-provenance.mjs:1` scripts/ is outside the lint and format:check globs (packages/* only), so the new script is never linted or format-checked. Acceptable for one small file; consider adding scripts/ to the globs.

**Verdict: approved** (6dae3a0)
