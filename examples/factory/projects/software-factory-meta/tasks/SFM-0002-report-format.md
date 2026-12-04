---
status: done
repo: .
depends_on: [SFM-0001]
touches: [packages/meta/src/report/, packages/meta/test/report/]
started: 2026-12-03 14:02
updated: 2026-12-03 14:09
pr: https://github.com/assisrafael/agentic-software-factory/pull/68
branch: task/SFM-0002-report-format
base_sha: 3482105a6bcc4d03b76890d27f62ff749f698dde
ci_state: green
review_verdict: approved
reviewed_sha: 592681f80063ecca94041fdb2b942668d0d8c72f
---

# Shared report and --json format with unavailable metrics

## Goal
One small library in `packages/meta/src/report/` that every report command uses to print a markdown report in the terminal and the same numbers with `--json`, marking metrics it could not compute.

## Details
- A metric is a name, a value (number, string or null), an optional unit, and, when the value is null, an `unavailable` reason that says why (for example "events.jsonl has no `merged` events", "gh not installed"). Reports are made of titled sections holding metrics and tables, plus notes (such as the window used or a heuristic's false-positive caveat).
- Renderers: markdown (headings, tables, an "Unavailable" section listing every metric with its reason, so none is silently dropped) and JSON (same data, stable key order, unavailable metrics present with `value: null` and the reason).
- A tiny argument parser shared by the commands: `--json`, `--help`, `--factory <dir>` (default: the factory folder resolved through `@software-factory/core`, `$FACTORY_CONTROL` first), plus a way for a command to declare its own flags (for example `--window-days`, `--repo`).
- Reports are read-only: nothing here writes to the factory folder, the repo or GitHub.
- Own only new files; no barrel file shared with other tasks.

## Acceptance criteria
- Unit tests cover markdown and JSON rendering of a report with computed and unavailable metrics, notes, tables, and the argument parser (including an unknown flag error).
- A metric with an `unavailable` reason appears in both outputs with that reason.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.

## Log

- 2026-12-03 14:02 dispatcher started builder in <worktree>
- 2026-12-03 14:20 builder opened PR #68; all checks pass; assumed JSON always carries unit/unavailable (null when absent)
- 2026-12-03 14:05 dispatcher started reviewer for 260420d
- 2026-12-03 14:06 review approved (round 1), waiting for your merge
- 2026-12-03 14:06 PR https://github.com/assisrafael/agentic-software-factory/pull/68 labeled approved
- 2026-12-03 14:09 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-03 14:09 PR https://github.com/assisrafael/agentic-software-factory/pull/68 (approved) merged into main on GitHub
- 2026-12-03 14:09 done: PR merged by the dispatcher
- 2026-12-03 14:09 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 14:05) - approved

Checks run on tip 260420d, all green: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (244 pass, 0 fail), `pnpm build:check` (no diff in `packages/*/dist`). `git status` clean afterwards.

Acceptance criteria met: unit tests cover markdown and JSON rendering (computed and unavailable metrics, notes, tables), the parser and the unknown-flag error; an unavailable metric carries its reason in both outputs, and a null value with no reason gets "no reason given" so none is dropped. Scope: five new files, all under the declared `touches` (`packages/meta/src/report/`, `packages/meta/test/report/`), no barrel file, nothing writes to the factory, repo or GitHub.

Findings (none blocking):

- nit: `packages/meta/src/report/args.ts:60` - a single-dash argument (`-h`, `-x`) is treated as a positional, so it is silently ignored instead of raising "unknown flag". A command that ignores positionals would run normally on `-h`. Treat any argument starting with `-` (other than a bare `-`) as a flag, or document that only long flags exist.
- nit: `packages/meta/src/report/args.ts:54-59` - a string flag takes the next argument even when it is another flag (`--repo --json` sets repo to `--json`); `--` alone reports "unknown flag: --". Consider rejecting a value that starts with `--`.
- nit: `packages/meta/src/report/args.ts:78` - `--factory=` (empty value) silently falls back to the default factory instead of an error.
- nit: `packages/meta/src/report/args.ts:48` - a command spec named `json`, `help` or `factory` is shadowed by the common flag with no error; a duplicate-name check would catch the mistake early.
- nit: `packages/meta/src/report/args.ts:69` - `Number()` accepts `0x10` and `1e3`; fine for now, just be aware.
- nit: `packages/meta/src/report/markdown.ts:5` - only table cells are escaped. A note, metric name or string value containing a newline breaks the `> ` blockquote or the list; a section titled "Unavailable" would collide with the generated one. Likely irrelevant for the commands planned, but cheap to normalise newlines in `metricLine` and notes.
- nit: `packages/meta/src/report/types.ts:7` - the doc says `unavailable` is "required when value is null", but the type does not enforce it (the renderers handle the gap). Either soften the comment or use a union type; `unavailable()` is the intended constructor.
- nit: table rows are not checked against `columns.length`; a ragged row yields a malformed markdown table.
