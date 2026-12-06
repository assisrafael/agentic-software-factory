---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0008, FHD-0009, FHD-0010, FHD-0011, FHD-0012, FHD-0013, FHD-0014, FHD-0015, FHD-0016, FHD-0017, FHD-0018, FHD-0019, FHD-0020, FHD-0021, FHD-0022, FHD-0023, FHD-0024, FHD-0025, FHD-0026, FHD-0027, FHD-0028, FHD-0029, FHD-0030, FHD-0031, FHD-0032]
touches: [packages/sf/README.md, README.md, docs/TAXONOMY.md, docs/GUARDRAILS.md, docs/FIELDS.md, examples/factory/README.md, packages/sf/commands/]
started: 2026-12-05 04:09
updated: 2026-12-05 04:12
branch: task/FHD-0034-fix-the-documentation-mismatches-readme-taxonomy
base_sha: 2e78491b29df9e6f2d6bdeded4fe35093a4c5ed0
pr: https://github.com/assisrafael/agentic-software-factory/pull/151
ci_seen: ccd960894e2a088226ac15268f4e6a550bdd2acf
ci_state: green
review_verdict: approved
reviewed_sha: f114cfa1e8b84e0872ed91fbed1be69beab36259
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Fix the documentation mismatches (README, TAXONOMY, GUARDRAILS, commands)

## Goal
The documentation says what the final code does. Findings C2-C4, C6-C11, C13, C17-C20, C22 (section 1 of `review-report.md`), checked against the code after all earlier tasks.

## Details
Earlier tasks update docs for their own behavior; this task is the sweep, so check each item against the final code and fix only what is still wrong:
- C3: README:152,341 and the commands `start.md`, `resolve.md` on where agent output lives (after the transcript task).
- C4, C2, C1: confirm the `gh pr view` count, `status` showing `check:` and blocked reason.
- C6: README:167 says a failed review is not retried; README:264 says a reviewer is run again for transient failures: reconcile.
- C7: README:121 "loop until nothing is todo/doing/review" vs "stays up when idle" (README:140).
- C8: README:296 "Not yet done" lists GOV-0009 and GOV-0008, both done: say what is still open (`## Result` redaction if not done by the engine-delivery task, journal archiving if `gc` does not do it).
- C9, C10: regenerate the GUARDRAILS role table from `ROLE_REGISTRY` (`decision` verb for builder and planner); mark gaps 9 (trace) and 11 (retention) mitigated and name what is left (dispatcher.log, journals).
- C11: token budget "cache reads excluded" also excludes cache writes (if not already fixed by the cost task).
- C13: `needs_human` also set by the provenance check (`agents/builder.ts:198-199`): add a code or update `docs/TAXONOMY.md:87`.
- C17: root README says the engine runs `.ts` via type stripping; the package README says it runs `dist/*.mjs` (`build.mjs`, node20): reword the root README.
- C18: README:44 optional frontmatter list is far from complete: link `docs/FIELDS.md` instead of listing fields (create it from `core/src/tasks/fields.ts` registry if missing).
- C19: usage text (done by the status task; verify).
- C20: `examples/factory/README.md:3,12` lists 4 projects (there are 8+) and says to clone `agentic-software-factory` into `.repos/` though every monorepo task uses `repo: .`.
- C22: README:218 feedback pass description: code makes `pr view --json createdAt` + REST reviews + REST comments (3 calls, `feedback.ts:149-155`).
- C21 / S1: do NOT edit the wording of `CLAUDE.md`, `.github/CODEOWNERS` or the human-only statements of GUARDRAILS: the owner does that in a human task.
Many of these files are listed in `.github/CODEOWNERS` (`docs/`): the PR waits for the owner under protected-path rules if configured; that is expected.

## Acceptance criteria
- For each listed id, the cited line now matches the code (write a one-line per-id statement in the Result, "fixed", "already fixed by <task>" or "n/a").
- `grep -rn "no events for\|\.dispatcher/logs/<task>\.log" packages/sf/README.md packages/sf/commands` shows no stale pointer unless the file really exists.
- `pnpm format:check` passes (docs are formatted) and all repo checks pass.

## Log

- 2026-12-05 03:48 dispatcher started builder in <worktree>
- 2026-12-05 04:08 dispatcher pushed task/FHD-0034-fix-the-documentation-mismatches-readme-taxonomy and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/151
- 2026-12-05 04:09 dispatcher started reviewer for ccd9608
- 2026-12-05 04:09 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 04:09 dispatcher started builder in <worktree>
- 2026-12-05 04:12 dispatcher started reviewer for f114cfa
- 2026-12-05 04:12 review approved (round 2), merging
- 2026-12-05 04:12 PR https://github.com/assisrafael/agentic-software-factory/pull/151 labeled approved
- 2026-12-05 04:12 PR https://github.com/assisrafael/agentic-software-factory/pull/151 (approved) merged into main on GitHub
- 2026-12-05 04:12 done: PR merged by the dispatcher
- 2026-12-05 04:12 removed worktree <worktree>

## Result

Rework round 1: fixed the must-fix in packages/sf/README.md. The sentence now says entry text is redacted by the Log and Review writers (log, assumption, decision, blocked, finding), and the result summary is redacted explicitly before it is written to ## Result. Docs-only change, no tests needed; grep confirms no 'stored as written' text remains.

## Review

### Round 1 (2026-12-05 04:09) - reviewer run e62fef75

- **must-fix** `packages/sf/README.md:280` The new sentence 'other entry text is stored as written' is wrong. Journal entries of type log, assumption, decision, blocked and finding are written through the Log and Review writers, which redact: appendLogText does `redact(msg)` (packages/core/src/tasks/frontmatter.ts:48), appendReviewText does `redact(rawEntry)` (frontmatter.ts:82). docs/GUARDRAILS.md gap 8 says the same. So the old 'Not yet done: secret redaction of entry text (GOV-0009)' is replaced by an inaccurate claim, which is the C8 item this task was meant to get right. Reword: entry text is redacted by the Log/Review writers, and the `result` summary is redacted explicitly before it is written to `## Result`.

- **nit** The Result's per-id list gives one line each, as required. C1/C2/C4 and C19 are marked 'already fixed' without evidence of the check; fine, but the other items (C3, C11, C13, C17, C18, C20, C22, C6, C7, C9, C10) I checked against the code and they match (review_retries in reviewer.ts, feedback.ts three calls, ROLE_REGISTRY, provenance needs_human, gc journal sweep, docs/FIELDS.md exists). The grep acceptance check returns nothing.

**Verdict: changes_requested** (ccd9608)

### Round 2 (2026-12-05 04:12) - reviewer run 80c2bdc7

- **info** `packages/sf/README.md:280` Round 1 must-fix resolved: entry text is redacted by the Log/Review writers and the result summary is redacted explicitly (journal.ts:221 setSectionText(... redact(...))). Checked docs/FIELDS.md exists and the stale-pointer grep returns nothing. Only change since round 1 is that one sentence.

**Verdict: approved** (f114cfa)
