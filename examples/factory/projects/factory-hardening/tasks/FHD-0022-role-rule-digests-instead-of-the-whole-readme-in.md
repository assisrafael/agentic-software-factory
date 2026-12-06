---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/rules/, packages/sf/src/agents/rules.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts, packages/sf/src/agents/scout.ts, packages/sf/src/agents/planner.ts, packages/sf/build.mjs, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 23:53
updated: 2026-12-04 23:57
branch: task/FHD-0022-role-rule-digests-instead-of-the-whole-readme-in
base_sha: 684e82bb2bdb003b362c37a3c59f10a7ee33c4b3
pr: https://github.com/assisrafael/agentic-software-factory/pull/138
ci_seen: a6986454d0bc6a96c05e4e8c98531337406d4d6c
ci_state: green
review_verdict: approved
reviewed_sha: a6986454d0bc6a96c05e4e8c98531337406d4d6c
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# One rules file per role, referenced by the README (W5)

## Goal
Each agent's prompt names the short rules file of its role instead of the whole plugin README. The role files are the single source of the role rules: the README links to them and does not repeat them. Finding W5.

## Details
Every agent is told to read the whole plugin README (60 KB, about 15k tokens) plus `config.yml` (`agents/rules.ts:13`, `builder.ts:54`, `reviewer.ts:64`). Estimated about 180k cache-read tokens per builder run, up to a third of builder input volume; the README would be about 40% of the 38k average cache writes.
- Add committed files `packages/sf/rules/<role>.md` for scout, builder, reviewer, resolver and planner, each about 1-2k tokens, written by hand. Move the rules each role needs out of the README into its file; the README keeps the overview and links to each role file in its role sections, so a rule lives in exactly one place. Rules shared by every role go in `packages/sf/rules/common.md`, also linked from the README.
- `rulesLines()` in `agents/rules.ts` names `common.md` and the role's file (and still `CLAUDE.md` and the factory folder's `RULES.md`, which extends but cannot override) instead of the README. The full README stays a reference for people.
- The files ship with the plugin: the plugin must still run with only `packages/sf/` copied (`pnpm run install-test`).
- Tests: each role file exists and is referenced by `rulesLines(role)`; each mentions that role's verbs from `ROLE_REGISTRY` and the rules the README used to demand (task file not edited, no merge, redaction note for builders); every `rules/*.md` link in the README resolves; the README no longer holds a second copy of those rules (a test that fails if a marker sentence appears in both).

## Acceptance criteria
- Prompt length per role drops substantially (report the byte counts in the Result).
- No rule is stated in both the README and a role file; the README links to the files.
- Tests above pass; `pnpm run install-test` and `pnpm smoke` pass. All repo checks pass.

## Log

- 2026-12-04 23:45 dispatcher started builder in <worktree>
- 2026-12-04 23:49 dispatcher pushed task/FHD-0022-role-rule-digests-instead-of-the-whole-readme-in and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/138
- 2026-12-04 23:51 dispatcher started reviewer for bfaf0bf
- 2026-12-04 23:53 Checks run on tip bfaf0bf: typecheck, lint, format:check, test (586 pass), build:check, smoke, install-test all pass. git status clean. Byte counts in Result are plausible (rules files total ~4-6 KB per role).
- 2026-12-04 23:53 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 23:53 dispatcher started builder in <worktree>
- 2026-12-04 23:55 dispatcher started reviewer for a698645
- 2026-12-04 23:57 Round 2: README garble fixed (Publishing is a proper bullet, trailer paragraph indented under it); run_tests/run_checks now named in Builders section. Checks on a698645 all pass: typecheck, lint, format:check, test (586 pass), build:check, smoke, install-test. git status clean.
- 2026-12-04 23:57 review approved (round 2), merging
- 2026-12-04 23:57 PR https://github.com/assisrafael/agentic-software-factory/pull/138 labeled approved
- 2026-12-04 23:57 PR https://github.com/assisrafael/agentic-software-factory/pull/138 (approved) merged into main on GitHub
- 2026-12-04 23:57 done: PR merged by the dispatcher
- 2026-12-04 23:57 removed worktree <worktree>

## Result

Rework: removed the stray '3. Commit on the task branch;' fragment so Publishing is a proper bullet with its trailer paragraph indented under it; added a bullet naming workers.run_tests and reviewer.run_checks (defaults true, verified in core defaults). README-only change.

## Review

### Round 1 (2026-12-04 23:53) - reviewer run cf3a23bb

- **must-fix** `packages/sf/README.md:305` The builder section is garbled by the edit: line 305 reads `3. Commit on the task branch;- Publishing: after its `result` is applied ...`. A leftover numbered-list fragment is glued to the bullet, so the 'Publishing' bullet renders as item 3 of a list that no longer exists. The following trailer paragraph (indented 3 spaces) hangs off it. Remove the stray `3. Commit on the task branch;` and re-indent the trailer paragraph as part of the Publishing bullet.

- **nit** `packages/sf/README.md:299` The README no longer mentions the settings `workers.run_tests` (was in the builder steps) and `reviewer.run_checks` (was in the reviewer checklist); the prompts still use them (builder.ts:68, reviewer.ts:73, resolver.ts:80). The only documentation of those settings was in the removed text. Keep a sentence naming them in the README's builder/reviewer sections or the Configuration section.

- **nit** The README's builder-section text on worktree/branch creation and the rework behaviour moved out, but README 'Task file format' keeps a long optional-fields paragraph while the template moved to common.md; fine. No other rule duplication found. Scout now reads common.md + scout.md + CLAUDE.md (4.6 KB) where it read nothing before; this is stated in the Result and matches the task, just noting it is a small prompt increase for scouts.

**Verdict: changes_requested** (bfaf0bf)

### Round 2 (2026-12-04 23:57) - reviewer run 146f0a79

**Verdict: approved** (a698645)
