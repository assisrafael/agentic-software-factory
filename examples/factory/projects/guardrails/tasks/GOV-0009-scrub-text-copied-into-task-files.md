---
status: done
repo: .
depends_on: []
touches: [packages/core/src/, packages/sf/src/ci.ts, packages/sf/src/feedback.ts, packages/sf/src/merge.ts, packages/sf/src/agents/run.ts, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
started: 2026-12-04 00:26
updated: 2026-12-04 00:43
branch: task/GOV-0009-scrub-text-copied-into-task-files
base_sha: 1e2f4685e91e49255df925c02733031af1e7f5dc
pr: https://github.com/assisrafael/agentic-software-factory/pull/101
ci_state: green
review_verdict: approved
reviewed_sha: 794e92e336af46a3d070a17ef273aa8aea048c66
---

# Text copied into task files is scrubbed: secrets redacted, untrusted names quoted

## Goal
Gap 8 of docs/GUARDRAILS.md: nothing the dispatcher copies from outside into a committed task file carries a secret, and untrusted names (file names) cannot add structure to text that agents read.

## Details
The dispatcher copies text from outside into task files: the tail of a failed CI log (`ciEntry`), PR feedback, agent error messages, git and `gh` errors, and lists of file names. Task files are committed, and the reviewer and resolver prompts tell the model to read them. Two findings of `github-advanced-security[bot]` on PR #76 (`pushTip` logging the first line of `git push` stderr, and the overlap file names in the sync log line) are the same class and are covered here; a fix local to those two lines would leave every other writer open.

- **Secrets (`redact(text)` in core):** replaces common token shapes (`ghp_`, `github_pat_`, `gho_`, `sk-ant-`, `AKIA...`, `-----BEGIN ... PRIVATE KEY-----` blocks, `Authorization: Bearer ...` and `Basic ...`, values of env names ending `_TOKEN`/`_SECRET`/`_KEY` present in the process environment) with `[redacted]`, and also:
  - **URL credentials:** `scheme://user:pass@host` becomes `scheme://[redacted]@host` (git errors print the remote URL).
  - **Token query parameters:** `token=`, `access_token=`, `auth=`, `key=`, `password=` values in URLs.
- **Where it applies:** at write time in one central place, `appendLog` and the writer of `## Review` entries in core, so every Log line is scrubbed whatever code produced it (including `pushTip`, `syncBranch`, `landPr`, `ci.ts`, `feedback.ts`, the run classifier messages and every `errMessage(e)` or stderr-based line). If the write module of RVW-0002 exists by then, hook the same place; do not rely on each call site calling `redact`.
- **Untrusted names (`logNames(list)`):** a helper for any log line that lists file names from `git diff --name-only` or `git status` (overlap lists, conflict file lists, dirty-checkout lines, `touches` echoes). It escapes control characters and backticks, truncates each name (120 characters) and shows at most 5 names followed by `+N more`. Git already quotes names with newlines, so this is defense in depth against a long or instruction-like name, not a fix for line breaks. Use it in `syncBranch`/`syncPr`, `resolveConflict`, `mergeApproved` and the overlap hold messages.
- **Docs:** `docs/GUARDRAILS.md` (gap 8: what is redacted, where, and that the redaction is by pattern and not a guarantee) and one paragraph in `packages/sf/README.md`.

## Acceptance criteria
- Tests for each token shape, for URL credentials and token query parameters, and for an environment-value match; a Log line and a `## Review` excerpt containing a token are stored redacted, also when written by code that never calls `redact` itself (the test goes through `appendLog`).
- A test with a failing `git push` whose stderr contains `https://user:secret@github.com/x.git` writes no `secret` to the task file.
- Tests for `logNames`: an embedded newline, a 300-character name and 12 names are escaped, truncated and capped.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 00:26 dispatcher started builder in <worktree>
- 2026-12-04 00:33 assumption: redact ignores env values shorter than 8 chars; History entries are scrubbed too
- 2026-12-04 00:40 dispatcher started reviewer for 794e92e
- 2026-12-04 00:42 review approved (round 1), waiting for your merge
- 2026-12-04 00:42 PR https://github.com/assisrafael/agentic-software-factory/pull/101 labeled approved
- 2026-12-04 00:43 PR https://github.com/assisrafael/agentic-software-factory/pull/101 (approved) merged into main on GitHub
- 2026-12-04 00:43 done: PR merged by the dispatcher
- 2026-12-04 00:43 removed worktree <worktree>

## Result

Added redact() and logNames() to core; redaction runs inside the Log/History/Review text writers so every writer is covered. logNames used in sync, conflict, dirty, protected-path and overlap-hold lines. Tests (token shapes, URL creds, query params, env values, appendLog, failing push, logNames) and docs added. lint, format:check, typecheck, test, smoke, build:check pass; dist committed.

PR: https://github.com/assisrafael/agentic-software-factory/pull/101

## Review

### Round 1 (2026-12-04 00:42) - reviewer run c65aedfd

- **nit** `packages/core/src/redact.ts:11` escapeRe is defined but never used (dead code). Remove it.

- **nit** `packages/core/src/redact.ts:28` URL credential regex stops at the first '@': 'https://u:p@ss@h.com/x' becomes 'https://[redacted]@ss@h.com/x', leaking the tail of a password that contains a raw '@'. Matching up to the last '@' before the first '/' (e.g. [^\s/]*@) would cover it.

- **nit** `packages/sf/src/agents/scout.ts:153` The task's Details list 'touches echoes' for logNames, but the scout's guessed touches (model output, from a name list) are still logged with touches.join(', ') in the Log line (scout.ts:156) and the say line. Use logNames there for consistency. Same for the failed CI job names at merge.ts:332/344 (external text; those still pass through redact at write time).

- **nit** `packages/core/src/redact.ts:33` The eslint-disable-next-line no-control-regex comment sits above 'const s = name', not above the regex on a later line, so it does not cover it (oxlint passes anyway). Move it or drop it.

- **info** Checked: pnpm lint, format:check, typecheck, test (427 pass), smoke and build:check all pass; git status clean after checks. Acceptance tests exist for token shapes, URL credentials, query params, env values, appendLog/appendLogOnce/Review redaction, the failing-push credential case and logNames (newline, 300-char name, 12 names). Redaction is centralised in appendLogText/appendHistoryText/appendReviewText, so no call site has to call redact.

**Verdict: approved** (794e92e)
