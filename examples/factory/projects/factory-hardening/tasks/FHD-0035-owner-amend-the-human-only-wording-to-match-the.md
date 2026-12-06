---
status: done
repo: .
touches: [CLAUDE.md, .github/CODEOWNERS, docs/GUARDRAILS.md]
depends_on: [FHD-0034]
started: 2026-12-05 04:12
updated: 2026-12-05 10:02
branch: task/FHD-0035-owner-amend-the-human-only-wording-to-match-the
base_sha: ef25d3829c155fe25e4a7ff36b61198dac067737
pr: https://github.com/assisrafael/agentic-software-factory/pull/152
ci_seen: d4939d59016456da1e9d133a051a39aaf985a781
ci_state: green
review_verdict: approved
reviewed_sha: d4939d59016456da1e9d133a051a39aaf985a781
human_merge: .github/CODEOWNERS
done_via: merged_by_person
---

# Amend the human-only wording to match the config (S1, C21)

## Goal
`CLAUDE.md`, `.github/CODEOWNERS` and `docs/GUARDRAILS.md` say what `merge.protected_paths` actually enforces. Findings S1, C21; decision in `project.md`.

## Details
The project owner decided that `packages/*/src/**` and `docs/**` are NOT added to `merge.protected_paths` (`examples/factory/config.yml` stays as it is), so the dispatcher may merge reviewed PRs touching them under `merge: auto`. Today `CLAUDE.md` ("Human-only paths") and `.github/CODEOWNERS` call those paths human-only and say the owner reviews every PR that touches them. This PR touches `.github/CODEOWNERS`, a protected path: the dispatcher does not merge it, the owner reviews and merges it.
1. Edit the "Human-only paths" section of `CLAUDE.md`: say which paths are enforced (the default `merge.protected_paths`) and that for the others the agent reviewer plus re-review on `merge.rereview_paths` is the accepted control.
2. Edit the `.github/CODEOWNERS` comments so they match. Do not remove or add entries: dropping owner review for a path is the owner's call; if the entries and the new wording disagree, say so in the PR body.
3. Edit the human-only statements and gap 3 of `docs/GUARDRAILS.md` the same way.
4. Open a PR with these three files and say in its body that it touches a protected path and needs the owner's merge.

## Acceptance criteria
- `CLAUDE.md`, `.github/CODEOWNERS` and `docs/GUARDRAILS.md` no longer claim that `packages/*/src/` and `docs/` are human-only unless the config enforces it.
- No CODEOWNERS entry is added or removed; any disagreement is listed in the PR body. All repo checks pass.

## Log

- 2026-12-05 04:12 dispatcher started builder in <worktree>
- 2026-12-05 04:13 dispatcher pushed task/FHD-0035-owner-amend-the-human-only-wording-to-match-the and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/152
- 2026-12-05 04:15 dispatcher started reviewer for d4939d5
- 2026-12-05 04:15 Verified: the protected_paths list in the new wording matches packages/core/src/config/defaults.ts; rereview_paths matches; no CODEOWNERS entry added or removed; config.yml untouched; no other human-only claims remain in CLAUDE.md or docs/. The PR body (disagreement note, protected-path note) was not visible to me; the task Result carries both.
- 2026-12-05 04:15 review approved (round 1), merging
- 2026-12-05 04:15 PR https://github.com/assisrafael/agentic-software-factory/pull/152 labeled approved
- 2026-12-05 04:15 touches protected path(s) .github/CODEOWNERS; not merged by the dispatcher, a person must merge it (PR labeled needs-human-merge)
- 2026-12-05 10:02 done: PR merged
- 2026-12-05 10:02 removed worktree <worktree>

## Result

Amended the human-only wording in CLAUDE.md, .github/CODEOWNERS (comments only) and docs/GUARDRAILS.md (gap 3) so it says what merge.protected_paths enforces (default list). For packages/*/src/ and docs/, the accepted control is the agent reviewer plus re-review on merge.rereview_paths. config.yml is unchanged.
Disagreement for the PR body: CODEOWNERS entries for packages/sf/src/, packages/core/src/ and docs/ are kept, as required. They request owner review but are not a merge gate (0 required reviews, not in protected_paths), so under merge: auto those PRs may be auto-merged. Dropping them is the owner's call.
The PR touches .github/CODEOWNERS, a protected path: it needs the owner's merge.
Checks: lint and format:check pass; docs-only change, so no tests were affected.

## Review

### Round 1 (2026-12-05 04:15) - reviewer run e0416822

**Verdict: approved** (d4939d5)
