---
status: done
repo: .
depends_on: []
touches: [.github/workflows/ci.yml]
started: 2026-12-04 20:03
updated: 2026-12-04 20:35
branch: task/FHD-0036-owner-pin-the-claude-cli-version-in-ci-s3
base_sha: 89ead23223602ab8a4b3826c9b0f6035f8458575
pr: https://github.com/assisrafael/agentic-software-factory/pull/122
ci_state: green
review_verdict: approved
reviewed_sha: d833c40f5789b7b698d8fb1c09ac673debe8be35
human_merge: .github/workflows/ci.yml
done_via: merged_by_person
---

# Pin the Claude CLI version in CI (S3)

## Goal
CI installs a fixed version of `@anthropic-ai/claude-code`. Finding S3. `.github/` is a protected path: the dispatcher does not merge this PR, the owner reviews and merges it.

## Details
`.github/workflows/ci.yml:68` installs `@anthropic-ai/claude-code` unpinned and globally on every run, which contradicts the SHA-pinning of actions in the same job.
- Change the install to `@anthropic-ai/claude-code@<x.y.z>`. Choose the version the factory runs today (`claude --version` on the machine, else the latest stable on npm), and record the choice and its reason with `sf-builder decision`, so the owner can check it in review.
- Keep the rest of the job unchanged. If the version is also referenced elsewhere in `.github/`, change those places to match.
- Open the PR as usual and say in its body that it touches a protected path and needs the owner's merge.

## Acceptance criteria
- `grep -E 'claude-code@[0-9]+\.[0-9]+\.[0-9]+' .github/workflows/ci.yml` matches, and no unpinned `claude-code` install remains.
- The version and its reason are in the Log as a decision. All repo checks pass.

## Log

- 2026-12-04 20:03 dispatcher started builder in <worktree>
- 2026-12-04 20:05 decision: Pinned @anthropic-ai/claude-code@2.1.337: it is the version 'claude --version' reports on the factory machine and also the latest on npm, so CI matches what the factory runs.
- 2026-12-04 20:10 dispatcher started reviewer for d833c40
- 2026-12-04 20:12 Verified: one-line pin to 2.1.337 matches local 'claude --version'; no other claude-code reference in .github; grep criterion matches; pnpm test 519/519 pass; decision is in the Log; worktree clean.
- 2026-12-04 20:12 review approved (round 1), waiting for your merge
- 2026-12-04 20:12 PR https://github.com/assisrafael/agentic-software-factory/pull/122 labeled approved
- 2026-12-04 20:12 touches protected path(s) .github/workflows/ci.yml; not merged by the dispatcher, a person must merge it (PR labeled needs-human-merge)
- 2026-12-04 20:35 done: PR merged
- 2026-12-04 20:35 removed worktree <worktree>

## Result

Pinned CI install to @anthropic-ai/claude-code@2.1.337 (the local and latest npm version). grep acceptance check matches; pnpm test passes. Protected path: owner must merge.

PR: https://github.com/assisrafael/agentic-software-factory/pull/122

## Review

### Round 1 (2026-12-04 20:12) - reviewer run 4136300e

**Verdict: approved** (d833c40)
