# Software factory review (read-only), 2026-12-04

Scope: `packages/sf` (engine, commands, sidebar mod), `packages/core`, `examples/factory` (config, tasks, `.dispatcher/` state and logs), `docs/`, `.github/`, `.githooks/`. Nothing in the workspace was changed. The only commands run were `dispatch.mjs status | doctor | lint | trace`, `view.mjs json`, and the read-only `packages/meta` reports.

Evidence base: `dispatcher.log` (18,316 lines, 2026-12-02 to 2026-12-04), `events.jsonl` (505 agent runs), 363 `.dispatcher/logs/*.log` and their `.out.json`, `sidebar.log`, the journals, and the Logs of all 159 task files.

## Executive summary

The factory works. 158 of 159 tasks are done, first-pass approval is 80%, and the median lead time is 23 minutes. Most of the friction comes from a few concrete bugs and from deterministic work that agents still do.

1. **A live bug produces wrong task state** (E1). When a builder reports `result` and has not exited yet, a reviewer can start in the same pass. Snapshotting then fails with `EACCES`, which leaves the reviewer process running with no record. The next pass treats the dispatcher's own writes as an agent edit and reverts them. It happened twice: KGR-0009 at 04:11 and GOV-0010 at 16:49 today. **GOV-0010 is now `blocked [builder_failed]`.** Its builder succeeded and an orphaned reviewer *approved* the work, but that verdict was dropped as "a run the dispatcher did not start", and its `## Result` was reverted to an older one.
2. **Every `dispatch.mjs` subcommand prints a stray `no events for <cmd>` line** (E2). The metrics CLI is bundled into `dist/dispatch.mjs`. This breaks `lint --json`, `doctor --json`, `trace --json` and `graph --json` (verified: the output is not valid JSON), and it runs a full metrics compute on every call.
3. **A `repo:` given as a name is broken in five places** (E3). Since #57 a repo can be a name such as `notes-app`, but the reviewer start, resolver start and collect, `cancel` and the `done` stats still pass the raw `repo:` value to `git -C`. That only works for `repo: .`, which is all the factory has run since #57. The next product-repo project will fail at review time.
4. **Governance does not match the rules** (S1). `CLAUDE.md` makes `packages/*/src/` and `docs/` human-only. `merge.protected_paths` does not include them, so the dispatcher auto-merges engine PRs (KGR-0009 is one).
5. **Agents do deterministic work and fail at it** (W1, W2). Of 23 CI send-backs, 9 were Format check, Dist up to date or the trailer check. Three tasks (GOV-0008, GOV-0010, KGR-0008) got stuck because a builder pushed commits with bad trailers before the engine could normalise them. Pushing, opening the PR, fixing trailers and running format/build fixups belong in the engine.
6. **Observability gaps.**
   - All 363 `.log` files are empty, and README, `/sf:dispatcher:start` and the Log lines still point at them.
   - `.out.json` is overwritten on every run.
   - No command shows an agent's final message.
   - `status` does not show the blocked reason (TAXONOMY.md says it does) and prints all 158 done tasks.
   - The NEEDS YOU line uses the last Log line, which for GOV-0010 is "journal: dropped 4 entries…".
7. **Tokens are spent on context, not work** (O4, O5, E12). Every agent is told to read the 60 KB README; on a rough estimate that is up to about a third of builder input-token volume. Reviewers re-run the full check suite that CI already passed. The token budget excludes cache tokens, which are more than 98% of input volume, while `total_cost_usd` sits unused in every `.out.json`.

Findings are grouped by dimension below. Each has an ID, severity, evidence, fix, effort (S/M/L) and whether it touches a human-only path (CODEOWNERS).

---

## 1. Consistency: code against documentation

| ID | Mismatch | Doc side | Code side | Sev | Fix | Effort | Human-only |
|---|---|---|---|---|---|---|---|
| C1 | `status` is said to show `blocked_reason`; it prints `blocked   GOV-0010-…` with no reason | `docs/TAXONOMY.md:71` | `packages/sf/src/dispatch.ts:179` (blocked phase gets no note) | med | Print `[reason]` plus the first line of the detail | S | yes (src, docs) |
| C2 | `status` is said to show the `check:` of each open human task; it does not | `packages/sf/README.md:51` | `dispatch.ts:154-183` | low | Print `check:` for `human_step` tasks | S | yes |
| C3 | Agent logs are said to be in `.dispatcher/logs/<task>.log` ("the reason is in…"). All 363 `.log` files are 0 bytes; the content is in `.out.json` | `README.md:152`, `README.md:341`, `commands/dispatcher/start.md:13`, `commands/task/resolve.md:13` | `agents/run.ts:113-117` (stderr goes to `.log`, `--output-format json` goes to `.out.json`) | med | Point docs at `.out.json`, or log a transcript (see U4) | S | partly |
| C4 | "One `gh pr view` call per review task per pass" | `README.md:195` | `pass.ts:77` makes a separate `gh pr view --json state` call before `prSignals`' `readView` (`ci.ts:53`) | low | Fold `state` into `readView`, which already requests it (`ci.ts:61`), and drop the pass.ts call | S | yes |
| C5 | "A reviewer starts only once CI is green" | `README.md:210` | `agents/reviewer.ts:246` only skips `pending` and `red`. An unset `ci_state` (fresh PR, PR pass skipped because the builder was live) starts a review before CI: KGR-0009 reviewer at 04:11, CI still pending at 04:11-04:12 | med | Require `ci_state === 'green'` for tasks with `pr` | S | yes |
| C6 | Review failure is "not retried" vs "a reviewer is run again, counted in review_retries" | `README.md:167` vs `README.md:264` | `reviewer.ts:147-160` retries transient failures | low | Fix line 167 | S | no |
| C7 | `run` "loops until nothing is todo/doing/review" vs "stays up when idle" | `README.md:121` vs `README.md:140` | `idle.ts`, `dispatch.ts:441` | low | Fix line 121 | S | no |
| C8 | "Not yet done: secret redaction of entry text (GOV-0009) and archiving finished tasks' journals (GOV-0008)". Both tasks are `done`. Log lines are now redacted (`core/src/tasks/frontmatter.ts:48`), but `## Result` is not (an `edit` op, `journal.ts:206`) and journals are never archived (`prune.ts`) | `README.md:296` | as cited | low | Rewrite the line to say what is still open | S | no |
| C9 | GUARDRAILS role table lacks the `decision` verb for builder and planner | `docs/GUARDRAILS.md:42,45` | `src/journal.ts:52`; `README.md:284` | low | Regenerate the table from `ROLE_REGISTRY` | S | yes (docs) |
| C10 | GUARDRAILS gaps 9 (trace) and 11 (retention) still read as open; `trace` and `prune` exist | `docs/GUARDRAILS.md:81,83` | `src/trace.ts`, `src/prune.ts` | low | Mark them mitigated and name what is left (dispatcher.log, journals) | S | yes |
| C11 | The token budget is "input+output, cache reads excluded"; cache *writes* are excluded too | `README.md:84`, `docs/GUARDRAILS.md:78` | `src/budget.ts:7-9` | low | Fix the docs (and see E12) | S | yes |
| C12 | "The dispatcher no longer trusts `status`, `pr` or `review_verdict` written by an agent". `pr` comes straight from `sf-builder result --pr`, unchecked | `README.md:374` | `src/journal.ts:211` | med | Verify the PR (see S4) or engine-owned PRs (W1) | S | yes |
| C13 | `needs_human` = "the builder reported blocked itself"; the provenance check also sets it | `docs/TAXONOMY.md:87` | `agents/builder.ts:198-199` | low | Add a code `provenance` or update the doc | S | yes |
| C14 | `rework_queued` with reason `ci`. A CI send-back sets `ci_round`, not `rework_round`, so the task shows `eligible`/"ready" | `docs/TAXONOMY.md:104`, `phase.ts` label "CI · rework queued" | `core/src/tasks/phase.ts` (todo branch needs `rework_round > 0`); `merge.ts:363-370` | low | Treat `rework_reason` and `ci_round` as rework in `taskPhase` | S | yes |
| C15 | `/sf:task:add` template says `repo: /absolute/path` and hardcodes `/root/workspace`; the README says repo is a name or `.` and absolute paths are not portable | `commands/task/add.md:8,38` | `README.md:21`, `examples/factory/README.md:5` | med | Change the template to `repo: <name or .>` and drop the machine path | S | no |
| C16 | Heartbeat freshness is 90 s in docs and dispatch, but the view (sidebar, watch) uses 60 s | `README.md:150` | `dispatch.ts:69` (90) vs `view.ts:209` (60) | low | One constant in core | S | yes |
| C17 | The root README says the engine runs `.ts` sources via type stripping; the package README says it always runs `dist/*.mjs` | `README.md:9` | `packages/sf/README.md:11`, `build.mjs` (target node20) | low | Reword the root README | S | no |
| C18 | Optional frontmatter list is far from complete (missing `retries`, `retry_after`, `review_retries`, `ci_seen`, `ci_rerun_*`, `scouted`, `resume`, `human_merge`, `feedback_threads`, `blocked_reason`, `blocked_dep`, `done_via`, `protected_paths`) | `README.md:44` | `core/src/tasks/fields.ts` (registry) | low | Link `docs/FIELDS.md` instead of listing fields | S | no |
| C19 | Usage line and header omit `resolve`, `history`, `graph` | `dispatch.ts:6-18,394` | `dispatch.ts:359` | low | Generate usage from one table | S | yes |
| C20 | Sample factory README lists 4 projects (there are 8) and says to clone `agentic-software-factory` into `.repos/` though every monorepo task uses `repo: .` | `examples/factory/README.md:3,12` | task frontmatter | low | Update | S | no |
| C21 | Human-only `packages/*/src/`, `docs/` ("the owner reviews every PR that touches them") vs the dispatcher auto-merging them | `CLAUDE.md` (Human-only paths), `.github/CODEOWNERS` | `config.example.yml:91` defaults, `examples/factory/config.yml` (no `protected_paths`) | **high** | See S1 | S | config: no |
| C22 | Feedback pass described as `gh pr view --json reviews,comments,commits,createdAt` + inline comments; code makes `pr view --json createdAt` + REST reviews + REST comments (3 calls) | `README.md:218` | `src/feedback.ts:149-155` | low | Fix the doc | S | no |

---

## 2. Efficiency and accuracy

### E1. A reviewer starts while the builder is still alive, leaving an orphaned agent and reverted state (high)

**Evidence**

- `dispatcher.log:18126-18134` (KGR-0009) and `:18312-18316` (GOV-0010):
  - `starting reviewer`
  - `could not start reviewer (EACCES … copyfile <task>.md -> .dispatcher/snapshots/<task>.md)`
  - `reverted a direct edit of the task file by a builder (status, updated, review_verdict, reviewed_sha)`
  - `builder exited without finishing -> blocked (ok: … I pushed the work to PR #102 and reported the result …)`
  - `dropped 4 journal entries (… verdict from run 5503260d…, which the dispatcher did not start)`
- The dropped GOV-0010 verdict is `approved` for `c7b45ed` (tail of `.dispatcher/journal/GOV-0010-human-check-allowlist.jsonl`).
- GOV-0010 now shows `blocked_reason: builder_failed`, and its `## Result` is the stale text from the CI round.

**Mechanism (verified in code)**

1. `sf-builder result` is applied at the start of a pass (`pass.ts:63`) while the builder process still runs, and the task becomes `review`.
2. `startReviews` checks only reviewer and resolver records, not a live builder (`agents/reviewer.ts:244`).
3. `spawnClaude` spawns the child **before** `snapshotTask`/`lockTask` and before writing the record (`agents/run.ts:138-151` vs `152`). When `snapshotTask` throws, the reviewer keeps running untracked, consuming a slot and tokens, and its journal is later dropped.
4. `snapshotTask` and `refreshSnapshot` use `fs.copyFileSync`, which copies the 444 mode onto the snapshot (`lib.ts:162,616`). On this mount the next copy over a 444 file fails, even as root. `refreshSnapshot` swallows that failure (`lib.ts:159-166`), so the snapshot goes stale.
5. `restoreAgentEdits` (`lib.ts:648-692`) then reverts the dispatcher's own writes.

**Why it matters:** a successful task ends up blocked, an approval is lost, a full agent run is wasted, and the operator must hand-edit the task file.

**Fix**

- `startReviews` (and `startPlanner`, `startResolver`) refuse while any agent record for the task is alive.
- In `spawnClaude`, snapshot and lock *before* `spawn`; if the spawn or record write fails, kill the child (`process.kill(-pid)`).
- Write snapshots with `writeFileSync(..., {mode: 0o644})` after `rmSync`, not `copyFileSync`.
- Make `refreshSnapshot` failures loud (an event plus a say line).
- In `restoreAgentEdits`, compare against a hash of the last factory write stored in the record instead of a copy that can go stale.
- Add tests for the live-builder and snapshot-failure paths.

Effort M. Touches `packages/sf/src` (human-only).

### E2. `dist/dispatch.mjs` runs the metrics CLI: stray output, corrupted JSON, wasted work (high)

**Evidence**

- `node dist/dispatch.mjs status` prints `no events for status` first. `doctor`, `lint` and `trace` print `no events for doctor|lint|trace`.
- `lint --json | python -c json.load` fails with `Expecting value: line 1 column 1`.
- The dispatcher log has 44 `no events for run` lines (one per start since 2026-12-03 00:32).

**Cause:** `src/metrics.ts:362` guards its CLI with `process.argv[1] === fileURLToPath(import.meta.url)`. Bundled into `dispatch.mjs` (via `pass.ts` → `writeMetricsFile`), that test is true for every dispatch subcommand, and `compute()` reads all of `events.jsonl`. `budget.ts:2` even warns about this.

**Fix:** move the CLI into its own entry (`metrics-cli.ts`, built as `metrics.mjs`) and keep `metrics.ts` a library. Add a test that `dispatch.mjs lint --json` parses. Effort S. Human-only (src).

### E3. The raw `repo:` value is used as a path; name refs have been broken since #57 (high, latent)

**Evidence**

- `agents/reviewer.ts:85-88,100`: `git(repo, 'rev-parse', branch)` and `addDirs: [ROOT, CONTROL, repo]` with `repo = task.fm.repo`.
- `agents/resolver.ts:98-101,111`, and `156-173` (collect: `git(repo, …)`, `pushBranch(repo, …)`, `setApprovedLabel(repo, …)`).
- `projects.ts:107-133` (`cancel`: `gh pr close` with `cwd: repo`, `git(repo, 'worktree', 'remove' …)`, `git(repo, 'branch', '-D' …)`).
- `lib.ts:408-410` (`finish` stats).
- `repo: notes-app` and `repo: todo-app` resolve via `repoOf()` to `<workspace>/.repos/<name>`, but `git -C notes-app` runs relative to the dispatcher's cwd (the factory folder, or `packages/sf` when started from the sidebar, `view.ts:599`).
- All 50 product-repo tasks finished on 2026-12-02, before #57 (2026-12-03), so these paths have never run with a name ref. 107 tasks use `repo: .`, which works by accident because the cwd is inside the monorepo.

**Fix:** use `repoOf(t)` everywhere. Add a lint or type guard (for example a branded `RepoPath` type) and a pass test with `repo: <name>` covering review, resolve, cancel and finish. Effort S-M. Human-only.

### E4. Re-review after a sync counts generated files as overlap (medium)

**Evidence:** of the 6 "synced with main … needs a new review" lines, 5 name `packages/sf/dist/*.mjs` as "changed on both sides". For example, `dispatcher.log` 2026-12-03 17:16 (RVW-0002): "packages/sf/README.md, packages/sf/dist/dispatch.mjs changed on both sides". Over 30 syncs, events show 9 re-reviews and 21 carries.

**Cause:** `syncBranch` computes `overlap` from raw `git diff` (`merge.ts:225-228`) without `dropGenerated()`, which the scheduler uses (`overlap.ts:107`).

**Fix:** filter `onBranch` and `baseChanged` through `dropGenerated`. Optionally also treat a clean three-way merge of append-only docs as a carry-over. Effort S. Saves a reviewer run (about 200k input tokens, about 2 min) per needless re-review.

### E5. Overlap holds are coarse; README.md and `test/` serialise the engine projects (medium)

**Evidence**

- 4,667 `held, overlaps` lines. By file: `packages/sf/README.md` 904, `packages/sf/test/` 597, `lib.ts` 365, `dispatch.ts` 353.
- Only 28 real merge conflicts happened (events `conflict`), each resolved by a resolver for about 4% of tokens (meta cost report).
- Queue time median by project (meta delivery report): guardrails 568 min, model-and-graph 284 min, notes-app-poc 3.8 min.
- Stale `touches:` entries point at files that no longer exist (`packages/sf/src/*.mjs`, 27 entries). They still hold tasks: 138 hold lines on `packages/sf/src/view.mjs`.

**Why it matters:** the self-hosting projects are throughput-bound by the scheduler, not by agents.

**Fix**

- Add `scheduler.soft_paths` (default `['**/README.md', '**/*.md', '**/test/**']`): files whose conflicts are cheap, which never hold a task and are left to the resolver.
- Treat a directory `touches` entry as overlapping only when the other side changed an existing file in it.
- `lint` warns on non-glob `touches` entries that match no file in the repo's base for `todo` tasks.

Effort M. Human-only (src).

### E6. Self-update drains the pool although agents survive restarts (medium)

**Evidence:** 35 self-update restarts in 3 days; the drain wait added up to 79 min (10 min at most) of "no new agents, waiting for N running agent(s)" (computed from `dispatcher.log`). Meanwhile `commands/dispatcher/restart.md:12` states that running agents keep going and are picked up again.

**Fix:** restart at once when the record format is unchanged (the version stamp in records), and drain only on a declared incompatible change. Also skip the `pnpm build` when the `dist/` hash already matches the sources: there were 35 rebuilds right after merges that shipped a fresh `dist/` (`selfupdate.ts` `srcNewer` is mtime-based, and git checkout times make it true). Effort S-M.

### E7. CI triage gives builders noise, and CodeQL failures arrive with no detail (medium)

**Evidence**

- GOV-0010 Round 3 (`projects/guardrails/tasks/GOV-0010-…md`, `## Review`) quotes 12 lines of `actions/checkout` post-job credential cleanup (`UNKNOWN STEP … Removing includeIf entries`) and nothing about the failure. The builder then had to diagnose CI itself.
- 11 of the CI send-back entries are `check: CodeQL` with only a `/runs/<id>` URL. `ci.ts:29` matches only `/actions/runs/(\d+)`, so there was no rerun, no step and no detail (KGR-0003 lines 56-61).
- CI-round entries reuse "Round 1" headings next to the reviewer's own "Round 1" (KGR-0003:56 and :63), because `ciEntry` numbers with `rework_round + ci_round + 1` (`merge.ts:360`).

**Fix**

- Cut `--log-failed` output to the failing step's section and the `##[error]` lines, not the tail.
- For code-scanning checks, fetch `gh api repos/{o}/{r}/code-scanning/alerts?ref=refs/pull/<n>/head&state=open` and list rule, file and line.
- Use one round counter for `## Review`.

Effort S-M. Saves builder turns spent reproducing CI.

### E8. A planner-written `check:` that uses `gh` never passes when auth comes from `GH_TOKEN` (medium)

**Evidence:** `.dispatcher/human-check-results.json` holds `"RVW-0012…": "To get started with GitHub CLI, please run: gh auth login"`. RVW-0012's Log ends with "done by the human". `env` has `GH_TOKEN` and `~/.config/gh` has no hosts file.

**Cause:** checks run with a stripped environment (`README.md:50`, `human.ts:48`). Yet `README.md:51` says they use the dispatcher's `gh` credentials, which is true only for file-based auth.

**Fix:** have `doctor` warn when `gh` auth is env-based. Let the planner prompt avoid `gh` checks then, or pass a narrowly scoped token on purpose (`human.check_env: [GH_TOKEN]`, opt-in). Effort S.

### E9. The token budget and metrics ignore what costs money (medium)

**Evidence**

- Across 220 builder runs, events record 118.9M input tokens including cache. Of those, cache reads are 110.6M and cache writes 8.3M; budget-counted input+output is about 1.4M.
- `budget.ts:8` counts only `in + out`, roughly 1-2% of the volume.
- Every `.out.json` has `total_cost_usd` (for example GOV-0010: $0.376 for one builder run), but `readUsage` (`agents/run.ts:169-187`) discards it. `packages/meta` says "the factory records no money".
- The last runs alone (one `.out.json` per task and kind) add up to $71.6.

**Fix:** record `cost_usd` in `*_finished` events, add `budget.max_usd` per project, and show cost in `trace`, the overlay and `metrics`. Effort S-M.

### E10. Diverged PR heads are handled inconsistently (medium)

**Evidence:** `pushBranch` force-pushes a rejected `task/*` branch with a lease (`lib.ts:267-277`, README:343). `pushUnseenTip` refuses the same divergence and waits for a person (`merge.ts:383-388`, README:206). RVW-0020's Log has the "not an ancestor … needs a person" line. Three tasks blocked asking a person to approve a force-push (GOV-0008, GOV-0010, KGR-0008 Logs).

**Fix:** one policy. For `task/*` branches whose remote head was written by the factory (the lease is pinned to the observed head), let `pushUnseenTip` use `pushBranch`; otherwise list it under NEEDS YOU with a command (M5). Effort S.

### E11. "Builder exited without setting a final status (ok: …)" is blocked outright (medium)

**Evidence:** 3 `no_result` builder outcomes (events). KGR-0008 Log, 04:06: "The force-push was denied, so nothing is published and I have not reported a result".

**Fix:** when the run class is `ok` but no `result` or `blocked` arrived, resume the same session once with `claude -p --resume <session_id>` (the id is in `.out.json`) and a one-line nudge: "call `sf-builder result` or `sf-builder blocked`". This is cheaper than a fresh run and far cheaper than a human. Effort S.

### E12. Heartbeat is not refreshed during a pass or a self-update build (medium-low)

**Evidence:** `beat()` runs only at loop start and inside `sleepUntil` (`dispatch.ts:420,451`). A pass can contain several 360 s `gh pr merge` or push timeouts and a `pnpm build`. The view marks the dispatcher "stopped" after 60 s (`view.ts:209`). Another container takes the lock over after 90 s (`dispatch.ts:93`), which could produce two dispatchers.

**Fix:** beat inside `run()` (lib) at most every 10 s, or from a `setInterval` (the pass is sync, so use a worker or child heartbeat). Effort S.

### E13. Log noise and unbounded logs (medium)

**Evidence**

- `dispatcher.log` reached 2.1 MB in 3 days.
- Top repeated lines: `eligible, but usage limit holds new agents` 6,364; `N task(s) waiting on dependencies` 2,071; `eligible, but dispatcher is paused` 947; `CI … not for the current tip yet; waiting` 365.
- `prune` does not rotate `dispatcher.log`, `sidebar.log` or `journal/` (`prune.ts`).
- `view.ts:305-333` reads the whole `dispatcher.log` on every 3 s sidebar poll, and again for each approved task.

**Fix:** collapse per-task "waiting" lines into one per-pass summary that is printed only when it changes (the log-once idea from RVW-0008 applied to the pass report). Rotate `dispatcher.log` in `prune`. Have the view read only the file tail (seek to the last 64 KB). Effort S.

### E14. ENOMEM under load (medium, environmental)

**Evidence**

- 2026-12-04 12:18-12:26: 4 failed passes in a row (`pass failed (4 in a row): ENOMEM … scandir`) and self-update unable to read `dist/`.
- 162 ENOMEM stacks in `sidebar.log`.
- GOV-0010's builder ended at 12:29 on "crash failure (no output)".
- Each worktree installs its own `node_modules` (169 MB, `.worktrees/GOV-0010…/node_modules`). Every agent runs `pnpm test`/`smoke` in parallel with up to 3 agents.

**Fix**

- Make memory part of the slot logic: a `dispatcher.min_free_mb` that holds new agents when `/proc/meminfo` MemAvailable is low.
- Have `doctor` report the box size against `max_parallel_workers` (README:150 recommends 8 GB / 4 CPUs).
- A worktree setup step (W4) can use `pnpm install --offline --prefer-offline` from the shared store.

Effort S-M.

### E15. Small accuracy and efficiency defects (low)

- `dry-run` is not side-effect free:
  - `prSignals` calls `recordPrState` without an `act.dry` guard (`merge.ts:429`).
  - `activeHold` → `breakerHold` rewrites `breaker.json` on expiry (`agents/run.ts:362`), from `dry-run` and from every sidebar poll (`view.ts:339`).
- `commandTimeoutMs` re-reads and parses `config.yml` on every `git`/`gh` call (`lib.ts:225-234`).
- `markedGenerated` reads `t.fm.worktree`, which no longer exists since #57, so it always asks the main checkout (`overlap.ts:91`).
- `consolidateTaskJournal`, `restoreAgentEdits`, `lockTask` and `unlockTask` call `listTasks()` (parsing all 159 files) once per journal, snapshot or task, about 24 journals per pass and growing (`lib.ts:576,621,657`). Pass a task map instead.
- Finished tasks' journals and offsets are never removed (48 files).
- The reviewer Log says "review approved (round N), waiting for your merge" even in `merge.mode: auto` (`reviewer.ts:168`).
- Absolute machine paths are written into task Logs (`log: /root/workspace/examples/factory/.dispatcher/logs/…`, `builder.ts:274`, `reviewer.ts:224`, `resolver.ts:189`), contradicting "task files carry no machine path" (`examples/factory/README.md:5`).

---

## 3. Work distribution: CLI/engine vs agents

Data: builders average 12.7 turns and about 540k input tokens per run (mostly cache reads); reviewers 7.6 turns and about 208k; resolvers about 280k (events and `.out.json`).

| ID | Agent does today | Proposed engine step or CLI | Savings | Risk | Effort | Human-only |
|---|---|---|---|---|---|---|
| W1 | Builder pushes the branch, opens the PR (`gh pr create`) and reports the URL (`builder.ts:68-71`). Pushed commits with bad trailers can no longer be normalised (`checkProvenance` only rewrites unpushed ones, `builder.ts:184-204`). | After `sf-builder result`, the engine runs the provenance normaliser, `git push`, then `gh pr create --title <task title> --body <Result + assumptions + task link>` (or `gh pr edit`), and records `pr` itself. Drop `--pr` from the journal. | 9 of 23 CI send-backs were deterministic (Format 4, Dist 3, Trailer 2), about 9 builder runs at about 0.5M tokens each, plus 3 human interventions (GOV-0008, GOV-0010, KGR-0008). Removes untrusted `pr` (C12, S4). About 2-3 builder turns per task. | Low. The engine already pushes in `syncBranch` and `landPr`. | M | yes |
| W2 | Builder fixes formatting and stale `dist/` after CI fails. | A per-repo `fixups:` command list (sample: `pnpm format`, `pnpm build`) run by the engine in the worktree before the push; commit the result as `chore: fixups` with trailers. Or extend `.githooks/pre-commit` to run `oxfmt` on staged files. | Up to 7 CI rounds and their CI waits (about 10 min each). | Low-medium: the commands are repo-specific, so they must be declared, not guessed. | S-M | hook: yes |
| W3 | Reviewer re-runs typecheck, lint, test, build:check and smoke (`reviewer.ts:70-72`) though `startReviews` waits for green CI on the same tip. Every reviewer Log line in GOV-0010 and KGR-0009 lists the full suite. | `reviewer.run_checks: when_no_ci` (default): with a PR and green CI at the tip, the prompt says checks passed in CI (names them) and asks only for targeted reproduction. | Roughly 3-4 of 7.6 reviewer turns and 1-3 min wall per review, about 25-40% of reviewer tokens (estimate). 226 reviews. | Low: CI is the required check anyway. | S | yes |
| W4 | Builder runs `pnpm install` in each new worktree (169 MB per worktree; first commit triggers it via the hook). | Engine `setup:` step per repo when it creates the worktree (`pnpm install --frozen-lockfile --prefer-offline`). Failure means `start_failed` with the reason. | 1-2 builder turns per task; fewer ENOMEM spikes from concurrent installs. | Low. | S | yes |
| W5 | Every agent is told to read the whole plugin README (60 KB, about 15k tokens) plus `config.yml` (`agents/rules.ts:13`, `builder.ts:54`, `reviewer.ts:64`). | Generate role digests at build time (`dist/rules/<role>.md`, about 1-2k tokens: the rules that role needs) and inline them in the prompt. README only as reference. | If read in full: about 15k tokens of context × about 12 turns about 180k cache-read tokens per builder run, up to about a third of builder input volume (503k cache-read per run on average). Cache writes average 38k per builder run; README would be about 40% of that. | Low. Needs a test that digests mention the role's verbs. | M | yes |
| W6 | `/sf:task:add` (an agent) computes the next number, validates `depends_on` and cycles, and writes the file (`commands/task/add.md:52-59`). | `dispatch.mjs task add --project <id> --file draft.md` (human CLI) reusing `validateNewTask` and numbering from `sf-planner task add` (`planner-cli.ts`). The command keeps only the interview. | Fewer malformed tasks, and the same rules for both writers. | Low. | S | yes |
| W7 | `/sf:dispatcher:restart` makes the agent poll `status` every 2 s for 30 s (`restart.md:12`); `/sf:dispatcher:start` makes it compose `setsid nohup …` (`start.md:12`). | `dispatch.mjs start` (already exists as `view.mjs start`, `view.ts:583`) and `dispatch.mjs restart [--wait 30]`. | Tokens and flakiness of shell polling. | Low. | S | yes |
| W8 | `/sf:status` asks an agent to summarise 160 lines of `status` plus `project list` (done tasks included, against `status.md:10`). | `status --open` (default in the command) and `status --json`; a deterministic `status --summary`. | About 3-5k tokens per call; no LLM needed for the common case. | None. | S | yes |
| W9 | `/sf:project:new` step 2: the agent hand-edits `project.md` Goal (`project/new.md:11`). | `project new … --goal "<text>"`. | Small. | None. | S | yes |
| W10 | Builder adds trailers by hand (long prompt paragraph, `rules.ts:39`). | `git -c commit.template=…` or a worktree-local `prepare-commit-msg` (`extensions.worktreeConfig`) that appends the trailer block; the normaliser stays as backstop. | Prompt tokens; the 2 trailer CI failures. | Low. | S | yes |
| W11 | The operator reads `.out.json` to learn why a run ended. | Engine copies the final `result` (first 500 chars), `is_error`, `subtype`, `permission_denials` and `cost` into the run's `*_finished` event and shows it in `history`, `trace` and the overlay. | Operator time; makes U4 moot. | None. | S | yes |

**The reverse: engine logic that should be a judgment, by an agent or a person**

- **R1 (medium).** The `rework_limit` → `blocked` decision counts rounds only. GOV-0010 was blocked after three rounds that each found a *new* real bypass, which is good escalation; others are nit loops. A short "arbiter" run, or a summary in the block line ("round N found M new must-fix, K repeated"), would tell the person whether to raise the limit, split the task or rewrite it. The rewrite was done by hand in GOV-0010 (Log, 13:00).
- **R2 (medium).** Planner-written `check:` shell is executed unattended by the engine (`human.ts:48`, still `/bin/sh -c` on main). Whether a probe is safe is a person's judgment at `project resume` (README:51), and the fix (GOV-0010) is stuck behind E1. Until it lands, consider not running `check:` at all unless a person approved that exact text (store a hash on approval).
- **R3 (low).** Re-review after sync (E4) is file-overlap based. A cheap diff-classifier agent is not needed; filtering generated files is enough. Keep it deterministic.

---

## 4. Missing day-to-day commands

| ID | Command (proposal) | Behaviour | Manual workaround seen | Sev | Effort |
|---|---|---|---|---|---|
| M1 | `dispatch task retry <task> [--reset-rounds] [--keep-branch]` (alias `unblock`) | Goes through the writer lock. Refuses while an agent is live. Sets `todo`, clears `blocked_reason`/`blocked_dep`/`retry_after`, optionally zeroes `rework_round`/`ci_round`/`conflict_round`/`merge_attempts`/`retries`, writes a Log line "retried by a person". | README:349 says "edit the task and set `status: todo`". GOV-0010 Log 13:00: "rewritten by hand after rework_limit … rework counter reset". A hand edit during a run is reverted (README:374). | high | S |
| M2 | `dispatch task set <task> key=value…` | Safe edit of registry fields (validated by `fields.ts`), via `updateTask`, refreshing the snapshot. | Hand edits of frontmatter (rework counters, `touches`, `merge`, `overlap`). | med | S |
| M3 | `dispatch task show <task>` / `logs <task> [--kind builder\|review\|resolve] [--all]` | Status, phase, blocked reason plus the Log line that set it, rounds, retries, PR/CI, live agents, worktree state, and the last run's `result`, `is_error`, `permission_denials`, cost; lists `.failed.json` copies. | Reading `.out.json` by hand to see why a task blocked (this session); `.log` files are empty (C3). | high | S |
| M4 | `dispatch task review <task>` | Re-queues a review: clears `review_verdict: failed`/`reviewed_sha`. | README:167 "not retrying, you decide", with no command to decide. | med | S |
| M5 | `dispatch task push <task> [--lease]` | Pushes the branch to its PR, with `--force-with-lease` pinned to the observed head for `task/*` only. Logs both SHAs. | "PR head … is not an ancestor … needs a person" (RVW-0020 Log); builders blocked asking for force-push approval (GOV-0008, GOV-0010, KGR-0008). | med | S |
| M6 | `dispatch gc [--dry-run]` | Removes worktrees of done or cancelled tasks, deletes merged local `task/*` branches, prunes `git worktree` entries, archives journals, offsets and snapshots of finished tasks, drops stale `human-check*.json` entries, rotates `dispatcher.log`/`sidebar.log`. Folding this into `prune` is also fine. | 107 local `task/*` branches; worktree of done SF-0026 still present; 3 `prunable` worktrees in `/root/.worktrees`; 48 journal files; RVW-0012 (done) still in `human-check-results.json`. | med | S |
| M7 | `dispatch status --open\|--json\|--project <id>` | Filters, blocked reason, `check:` (C1, C2). | `/sf:status` prints 158 done tasks. | med | S |
| M8 | `dispatch restart` and `dispatch start` | See W7. | `restart.md` polling loop. | low | S |
| M9 | `dispatch cost [<task>\|--project <id>]` | Tokens and `$` from events (E9). | `packages/meta` reports tokens only. | low | S |
| M10 | `dispatch state commit` (or a decision to stop tracking state) | Commits factory task state on a branch and opens a PR, per CLAUDE.md git rules. | Hand commits titled "…; task state" (`d9722e2`, `1ca13fe`, `785f7eb`, `46add90`, `057e4a8`). Right now there are 55 modified or untracked task files in the main checkout (`git status`). | med | M |
| M11 | Bulk forms: `task retry --reason start_failed --all`, `project resume --all` | Same as M1, filtered. | — | low | S |

---

## 5. UX: sidebar, overlay, watch, status

| ID | Problem | Evidence | Fix | Sev | Effort |
|---|---|---|---|---|---|
| U1 | The NEEDS YOU or blocked text is the *last Log line*, not the reason line | `view.json` now: `GOV-0010 … blocked (builder_failed): journal: dropped 4 entries (finding from run 5503260d…)`; `view.ts:253,316` | Store `blocked_detail` (first line) when setting `blocked`, or pick the Log line written at the `blocked` transition | med | S |
| U2 | `status` misses the reason and `check:`, lists every done task, and starts with `no events for status` | C1, C2, E2 | M7 | med | S |
| U3 | The overlay summary lacks `blocked_reason`, rework/CI/conflict rounds, retries, tokens and cost, and the last agent result. Its only action is DONE for human tasks | `hooks/register.tsx:332-338,353-374` | Add a facts row; buttons RETRY (M1), REVIEW AGAIN (M4), RESOLVE (`/sf:task:resolve`), CANCEL (confirm), OPEN PR (prints the URL), LAST RUN (M3). All via `view.mjs <action>` like DONE | med | M |
| U4 | `.log` files are always empty; `.out.json` is overwritten each run and holds only the final message, so no agent transcript exists for audit | 363 of 363 `.log` files are 0 bytes; `agents/run.ts:116` opens `.out.json` with `'w'`; only failures are kept (`keepFailedOutput`, 15 files) | Run with `--output-format stream-json --verbose` into `<task>.<kind>.<run>.jsonl`, keep the final result object as `.out.json` (parse the last line), cover it with retention. Or at least stop pointing docs at `.log` | med | M |
| U5 | CI rework shows as "ready" instead of "CI · rework queued" | C14 | as C14 | low | S |
| U6 | Attention is truncated to 3 with "+N more" and cannot be expanded; 5 of 6 current entries are "complete: close it with /sf:project:done" | `register.tsx:512-517`; `view.json` attention | Rank blocked and failing items first (already the case), fold "project complete" into one line ("5 projects ready to close"), and add a key to expand | low | S |
| U7 | "running/stopped" flips to stopped during long passes (60 s threshold) and the sidebar says "dispatcher is not running, work is waiting" | E12, C16 | as E12 | low | S |
| U8 | The sidebar spawns 3 processes (`printenv`×2, `pwd`) plus `node view.mjs json` every 3 s, and the view re-reads `dispatcher.log` (2.1 MB) per poll, plus once per approved task; `inflightFootprints` runs git per in-flight task per poll | `register.tsx:24-47,311`; `view.ts:216,305-333` | `locate()` once per session; read the log tail; have the pass write footprints like `pr-state.json`; poll at 5 s | low | S |
| U9 | The reviewer Log says "waiting for your merge" in auto mode | `reviewer.ts:168` | Say "merging" vs "held for you" by effective mode | low | S |
| U10 | The token stats column says "tokens in/out, finished runs only" and shows in/out including cache, about 166M in. Huge numbers with no cost | `view.json` totals `165.8M in / 2.0M out` | Show `$` (E9) | low | S |

---

## 6. Security, governance and guardrails

- **S1 (high). Human-only paths are auto-merged.**
  - Evidence: `CLAUDE.md` ("Human-only paths": `packages/sf/src/`, `packages/core/src/`, `docs/`; "the owner reviews every PR that touches them"); `.github/CODEOWNERS`. `merge.protected_paths` default (`config.example.yml:91`) has no `packages/*/src/**` or `docs/**`, and `examples/factory/config.yml` sets none. GUARDRAILS gap 3 (`docs/GUARDRAILS.md:75`) only *suggests* adding them. KGR-0009 (touching `packages/core/src`) was merged by the dispatcher at 04:15. The ruleset requires 0 approvals (`GUARDRAILS.md:9`).
  - Fix: either add `packages/*/src/**` and `docs/**` to `protected_paths` in `examples/factory/config.yml`, which makes those PRs `needs-human-merge`, or change CLAUDE.md to say the agent reviewer plus re-review on `rereview_paths` is the accepted control. This is an owner decision, not code.
  - Effort: S. Config is not human-only; CLAUDE.md is the owner's.
- **S2 (high, known).** Human `check:` still runs through `/bin/sh -c` on main (`human.ts:48`). Three review rounds of GOV-0010 found real bypasses (curl `-o`, `git ls-remote --upload-pack`). The fix exists on PR #102, but the task is wrongly blocked by E1. Unblock GOV-0010 (its orphaned reviewer approved `c7b45ed`; re-run a tracked review) and merge it by hand if `protected_paths` applies.
- **S3 (medium).** CI installs `@anthropic-ai/claude-code` unpinned and globally on every run (`.github/workflows/ci.yml:68`). This contradicts the SHA-pinning step in the same job. Pin a version (`@x.y.z`) or cache it. S, human-only.
- **S4 (medium).** The PR URL reported by an agent is trusted (C12). Verify `gh pr view <pr> --json headRefName,baseRefName,isCrossRepository` equals `task/<name>` against the base, in the factory's repo, before writing `pr` (or W1). S.
- **S5 (low).** `## Result` text is not passed through `redact()` (`journal.ts:206`, an `edit` op). Apply `redact` in `setSectionText` callers. S.
- **S6 (low).** `security` is still not a required check (`CLAUDE.md`, GUARDRAILS gaps 7 and 8). A ruleset change, owner only.

---

## 7. Other: structure, portability, tests

- **O1 (medium, L). Task state is tracked in git but rewritten live in the shared main checkout.**
  - Evidence:
    - The main checkout is permanently dirty: 55 task or project files modified or untracked, `GOV-0009` renamed in place.
    - Hand "task state" commits (M10).
    - CLAUDE.md needs special rebase rules for these files.
    - Non-PR tasks of `repo: .` can never merge locally: 78 log lines "approved, waiting to merge: . has uncommitted changes (M examples/factory/projects/…)".
    - Builders working in the monorepo carry a stale copy of every task file (`builder.ts:55` warns them not to commit it).
  - Proposal, pick one:
    - (a) Move live task state out of the tracked tree: frontmatter state in `.dispatcher/state/<task>.json`, task files stay human-authored.
    - (b) Keep a separate state branch or worktree that the engine commits to.
    - (c) Untrack `examples/factory/projects/*/tasks` state fields via a sample snapshot.
  - Decide in a project plan.
- **O2 (low-medium). Config drift.** The sample `config.yml` lacks the `feedback`, `retention`, `human`, `budget` and `merge.protected_paths` keys. `migrate` only adds keys on a format version bump (`.factory-version` = 1, the keys came later). `doctor` reports "parses with no warnings". Have `doctor` warn about keys present in `config.example.yml` but absent from `config.yml`, and `migrate --add-missing-keys` add them as comments without a version bump. S.
- **O3 (medium). Test gaps that let E1-E3 through.**
  - No test starts a reviewer while a builder record is live.
  - No test covers a `snapshotTask` failure inside `spawnClaude`.
  - No pass test uses `repo: <name>` through review, resolve, cancel and finish (`pass.test.ts` uses `repo: x` only for eligibility).
  - No test asserts that `dispatch.mjs <cmd> --json` stdout is pure JSON.
  - The smoke test (`test/smoke.mjs`) could cover the last two cheaply.
  - S-M.
- **O4 (low). Stale or impossible `touches`.** 27 `touches` entries name `packages/sf/src/*.mjs` files that no longer exist (see E5); `lint` could flag them for open tasks. S.
- **O5 (low). Worktrees and branches accumulate.** `finish` removes the worktree but not the local branch (`lib.ts:427-436`): 107 local `task/*` branches, only 1 remote. See M6.

---

## Prioritized top 10

| # | ID | Title | Sev | Effort | Human-only |
|---|---|---|---|---|---|
| 1 | E1 | Reviewer starts during a live builder; orphaned agent; snapshot revert of dispatcher writes (GOV-0010 wrongly blocked right now) | high | M | yes |
| 2 | E2 | Metrics CLI bundled into `dispatch.mjs`: `--json` outputs broken, stray line on every command | high | S | yes |
| 3 | E3 | Raw `repo:` used as a path in reviewer, resolver, cancel and finish: breaks every product-repo project | high | S-M | yes |
| 4 | S1/C21 | Human-only paths auto-merged; align `protected_paths` with CLAUDE.md (owner decision) | high | S | config: no |
| 5 | W1+W2 | Engine owns push, provenance normalisation, fixups and PR creation | high | M | yes |
| 6 | M1+M3 | `task retry/unblock` and `task show/logs` (with last result, denials, cost) | high | S | yes |
| 7 | U1+U4+C3 | Blocked reason line instead of last Log line; real agent transcripts; docs stop pointing at empty `.log` | med | M | yes |
| 8 | W3+W5 | Reviewer skips checks CI already passed; role digests instead of the 60 KB README per run | med | M | yes |
| 9 | E4+E5 | Re-review and overlap ignore generated and soft paths (dist, README, test dirs) | med | S-M | yes |
| 10 | E9+E7 | Record `$` cost and budget on it; CI triage that extracts real errors and CodeQL alerts | med | S-M | yes |

Next tier: E6 (no drain on self-update), E10/M5 (one diverged-push policy plus `task push`), M6 (`gc`), M7/C1 (`status --open/--json`), E13 (log noise and rotation), E8 (gh-based checks under `GH_TOKEN`), O1 (task state out of the shared checkout), S3 (pin the CI Claude CLI).

## Suggested grouping into factory projects and tasks

**Project `engine-correctness` (ID `ENG`, critical).** Most of these touch `packages/sf/src`, so the owner reviews them.
- ENG-0001: Agent start is atomic and exclusive. No reviewer, resolver or planner while any agent of the task is live; snapshot and lock before spawn; kill the child on failure; snapshots written with an explicit mode; loud refresh failures; restore compares a stored hash (E1).
- ENG-0002: `metrics` CLI as its own entry; the `--json` outputs of `dispatch.mjs` are pure JSON (E2, test from O3).
- ENG-0003: `repoOf` everywhere, plus a pass test with `repo: <name>` through review, resolve, cancel and finish (E3).
- ENG-0004: Reviewer waits for `ci_state: green` on PR tasks (C5).
- ENG-0005: Heartbeat during long passes and builds; one freshness constant (E12, C16).
- ENG-0006: `dry-run` and `view` are side-effect free (E15).

**Project `engine-owned-delivery` (ID `DLV`, high).**
- DLV-0001: Engine pushes and opens or updates the PR after `result`; builder only commits; `pr` no longer comes from the journal (W1, C12, S4).
- DLV-0002: Per-repo `setup:` and `fixups:` commands in config (worktree install; format and build before push) (W2, W4, E14).
- DLV-0003: Trailer template in worktrees; the normaliser stays as backstop (W10).
- DLV-0004: One diverged-branch push policy (E10).
- DLV-0005: Resume a builder session once on an `ok` exit without a result (E11).

**Project `operator-commands` (ID `OPS`, high).**
- OPS-0001: `task retry|unblock` with `--reset-rounds` (M1).
- OPS-0002: `task show` / `task logs` with last-run result, denials, cost (M3, W11).
- OPS-0003: `task set`, `task review`, `task push` (M2, M4, M5).
- OPS-0004: `gc` (worktrees, branches, journals, stale check results, log rotation) (M6, E13 rotation).
- OPS-0005: `status --open|--json|--project`, blocked reason and `check:` (M7, C1, C2, W8).
- OPS-0006: `dispatch start|restart`; slash commands call them (W7, M8).
- OPS-0007: Human `task add` CLI with `validateNewTask`; `/sf:task:add` uses it (W6, C15).

**Project `cost-and-signal` (ID `CST`, medium).**
- CST-0001: Record `cost_usd`, add `budget.max_usd`, show cost in trace, overlay and metrics (E9, M9, U10).
- CST-0002: Role rule digests instead of the full README in every prompt (W5).
- CST-0003: `reviewer.run_checks: when_no_ci` (W3).
- CST-0004: CI triage: failing-step extraction, CodeQL alerts, one round counter (E7).
- CST-0005: Generated and soft paths in re-review and overlap; lint on stale `touches` (E4, E5, O4).
- CST-0006: Self-update without drain when records are compatible; skip the rebuild when `dist/` matches (E6).
- CST-0007: Log noise: per-pass summaries, log-once for waits (E13).

**Project `sidebar-ux` (ID `UX`, medium).**
- UX-0001: `blocked_detail` captured at the transition; NEEDS YOU and rows use it (U1).
- UX-0002: Overlay facts row and actions: retry, review again, resolve, cancel, last run (U3).
- UX-0003: Agent transcripts (`stream-json`) with retention (U4, C3).
- UX-0004: Attention ranking and folding; cheaper polling (U6, U8, U9, U5/C14).

**Project `docs-and-governance` (ID `DOC`, medium; several items are owner decisions).**
- DOC-0001 (human task): Decide on S1. Either add `packages/*/src/**` and `docs/**` to `protected_paths`, or amend CLAUDE.md.
- DOC-0002: README, TAXONOMY and GUARDRAILS fixes C2-C4, C6-C11, C13, C17-C20, C22.
- DOC-0003 (human): Pin the Claude CLI in CI (S3); make `security` required (S6).
- DOC-0004: `doctor` warns on env-based `gh` auth for checks, config key drift, memory against `max_parallel_workers` (E8, O2, E14).
- DOC-0005 (plan first): Where live task state lives (O1, M10).

**Immediate manual step, outside any project:** GOV-0010 is blocked only because of E1. Its PR #102 at `c7b45ed` got an `approved` verdict from the untracked reviewer. Re-queue a tracked review rather than rebuilding it: with no agent running, set `status: review` and clear `blocked_reason`, `review_verdict` and `reviewed_sha` (or use M4 once it exists).
