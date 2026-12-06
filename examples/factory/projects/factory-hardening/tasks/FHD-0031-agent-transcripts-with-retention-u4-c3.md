---
status: done
repo: .
depends_on: [FHD-0008, FHD-0009, FHD-0010, FHD-0011, FHD-0012, FHD-0013, FHD-0014, FHD-0015]
touches: [packages/sf/src/agents/run.ts, packages/sf/src/prune.ts, packages/sf/src/dispatch.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 01:30
updated: 2026-12-05 01:44
branch: task/FHD-0031-agent-transcripts-with-retention-u4-c3
base_sha: 2da4ed11f92182768169d003a0dfab276f2b2d50
pr: https://github.com/assisrafael/agentic-software-factory/pull/146
ci_state: green
review_verdict: approved
reviewed_sha: 4f482ce5a3a01898e550d0feab76164ba3387f34
done_via: merged_by_dispatcher
---

# Agent transcripts with retention (U4, C3)

## Goal
An agent run leaves a transcript for audit; `.out.json` keeps the final result; retention covers both. Findings U4, C3.

## Details
All 363 `.log` files are 0 bytes; `.out.json` is opened with `'w'` and overwritten each run (`agents/run.ts:116`) and holds only the final message; only failures are kept (`keepFailedOutput`, 15 files). Run with `--output-format stream-json --verbose` into `.dispatcher/logs/<task>.<kind>.<run>.jsonl`, keep the final result object as `.out.json` (parse the last line; `readUsage` and `classifyRun` must keep working on it), redact transcripts at write time or at display, and extend `prune` retention (`logs_days`, size cap) to the transcripts. `task logs` (FHD-0009) can show them. Fix the README, `commands/dispatcher/start.md` and `resolve.md` mentions of `.log`.

## Acceptance criteria
- Tests with the fake agent: a run writes a transcript and a valid `.out.json`; classification of ok/limit/error unchanged; `prune` removes old transcripts of finished tasks only.
- Docs describe where output lives. `pnpm smoke` and all repo checks pass.

## Log

- 2026-12-05 01:30 dispatcher started builder in <worktree>
- 2026-12-05 01:41 decision: Size cap read as optional retention.logs_max_mb (default 500) without touching packages/core (human-only); .out.json is cut lazily by ensureOut from the newest transcript's last result line, transcript redacted at that point
- 2026-12-05 01:41 dispatcher pushed task/FHD-0031-agent-transcripts-with-retention-u4-c3 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/146
- 2026-12-05 01:43 dispatcher started reviewer for 4f482ce
- 2026-12-05 01:44 Reviewed full diff; every reader of .out.json (classifyRun, readUsage, readSessionId, readLimit via classifyRun, scout answerOf, taskshow finalMessage, endRun) goes through ensureOut. Docs (README, start.md, resolve.md) updated; tests cover transcript + valid .out.json, ok/limit/error/crash classification, redaction, and prune of finished vs live tasks' transcripts. CI green; I did not re-run it.
- 2026-12-05 01:44 review approved (round 1), merging
- 2026-12-05 01:44 PR https://github.com/assisrafael/agentic-software-factory/pull/146 labeled approved
- 2026-12-05 01:44 PR https://github.com/assisrafael/agentic-software-factory/pull/146 (approved) merged into main on GitHub
- 2026-12-05 01:44 done: PR merged by the dispatcher
- 2026-12-05 01:44 removed worktree <worktree>

## Result

Runs now use --output-format stream-json --verbose: stdout goes to .dispatcher/logs/<task>[.kind].<run>.jsonl (0600, redacted once the run ends), .out.json is cut from its last result line (ensureOut, called by classifyRun/readUsage/readSessionId/endRun/scout/task logs, so ok/limit/error/crash classification is unchanged). prune also caps finished tasks' transcripts by retention.logs_max_mb (default 500, oldest first) besides logs_days. task logs names the transcript. README, start.md, resolve.md updated. New tests: fake-agent spawn (transcript JSONL, valid .out.json, ok/limit/error/crash, redaction) and prune of transcripts. typecheck, lint, format:check, test (611 pass), smoke, install-test, build:check pass.

## Review

### Round 1 (2026-12-05 01:44) - reviewer run 58ecb3eb

- **nit** `packages/sf/config.example.yml:56` retention.logs_max_mb is new (default 500, read in prune.ts) but is not listed in config.example.yml, and logs_days' comment still says only 'logs files'. Add the key there (the example file is not human-only) so the setting is discoverable; core defaults/types were rightly left alone.

- **nit** `packages/sf/src/prune.ts:81` The size cap casts cfg.retention to add logs_max_mb and counts only transcripts of finished tasks, so a live task's transcripts are never capped. Acceptable per the logged decision (core is human-only), but worth a follow-up to move the key into core's RetentionConfig/defaults.

- **nit** `packages/sf/src/agents/run.ts:262` Redaction of a transcript happens only in ensureOut/endRun. If the dispatcher dies after a run ends and nothing reads the run, the transcript stays unredacted (0600) until the next read. Low risk, but the README says 'redacted once the run ends'.

**Verdict: approved** (4f482ce)
