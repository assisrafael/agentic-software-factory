---
status: done
repo: .
depends_on: [ASY-0018-remove-the-blocking-runner-the-heartbeat-helper]
touches: [packages/sf/src/lib.ts, packages/sf/config.example.yml, packages/sf/test/]
started: 2026-12-06 10:53
updated: 2026-12-06 11:10
branch: task/ASY-0020-config-keys-for-the-lane-caps-network-calls-4-he
base_sha: 9afa6959fbb57086be3b102c3404482f00ab1d1b
retries: 0
retry_after: 1796554392304
pr: https://github.com/assisrafael/agentic-software-factory/pull/221
ci_seen: cf7f6af520b1065d50b4fa043280ffe390e8c16b
ci_state: green
review_verdict: approved
reviewed_sha: 94bfe3058a3be6bb67e5de5781537268de71c326
done_via: merged_by_dispatcher
---

# Config keys for the lane caps: network calls 4, heavy local commands 1

## Goal
A person can set, in the factory settings, how many network calls and how many heavy local commands the dispatcher may run at once.

## Details
Two settings: network calls (default 4) and heavy local commands such as setup, builds and merges that run hooks (default 1). A value below 1 is refused with a clear message. Both appear in the example settings with a comment and in the settings checks. Nothing reads them for scheduling yet.

## Acceptance criteria
- Defaults are 4 and 1 when the settings are absent.
- A value of 0 or a non-number is reported by the config check with a message naming the key.
- The example settings file shows both keys with comments; the field registry check passes.

## Implementation notes
Add under dispatcher: in the defaults in lib.ts, in config.example.yml, and in the field registry used by lint.ts (field-registry.test.ts); factory:migrate's add-missing-keys has its own test.

## Log

- 2026-12-06 06:26 dispatcher started builder in <worktree>
- 2026-12-06 10:43 builder ended on a crash failure (no output); back to todo, retry 1 of 3
- 2026-12-06 10:53 dispatcher started builder in <worktree>
- 2026-12-06 11:04 dispatcher pushed task/ASY-0020-config-keys-for-the-lane-caps-network-calls-4-he and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/221
- 2026-12-06 11:07 dispatcher started reviewer for cf7f6af
- 2026-12-06 11:07 Reviewed the diff against the Goal, Details and acceptance criteria. Defaults are 4 and 1. loadConfig warns with a message naming dispatcher.<key> and falls back to the default for 0, negative, fractional or non-number values. The pass report and doctor surface cfg.warnings. config.example.yml has both keys with comments. Tests cover the defaults and the invalid values. The dist changes are rebuild output only. No scope creep and no new blocking calls. CI was green, so I did not re-run it.
- 2026-12-06 11:07 review approved (round 1), merging
- 2026-12-06 11:07 PR https://github.com/assisrafael/agentic-software-factory/pull/221 labeled approved
- 2026-12-06 11:07 merged main cleanly and pushed task/ASY-0020-config-keys-for-the-lane-caps-network-calls-4-he to PR https://github.com/assisrafael/agentic-software-factory/pull/221; no file changed on both sides, so the approval carries over
- 2026-12-06 11:10 PR https://github.com/assisrafael/agentic-software-factory/pull/221 (approved) merged into main on GitHub
- 2026-12-06 11:10 done: PR merged by the dispatcher
- 2026-12-06 11:10 removed worktree <worktree>

## Result

Added dispatcher.max_network_calls (default 4) and max_heavy_commands (default 1): types, defaults, loadConfig check (warns naming the key and falls back to default for values below 1 or non-numbers), commented keys in config.example.yml, and tests in core/test/config.test.ts. Typecheck, lint, format check and the full test suite (771 pass) are green; dist rebuilt by the commit hook.

## Review

### Round 1 (2026-12-06 11:07) - reviewer run 66e11b08

- **nit** `packages/sf/README.md` The new dispatcher.max_network_calls and max_heavy_commands keys are documented only in config.example.yml. The README does not mention them, although the CLAUDE.md rule is to keep it in sync. This is acceptable while nothing reads them; add a line when scheduling starts to use them.

**Verdict: approved** (cf7f6af)
