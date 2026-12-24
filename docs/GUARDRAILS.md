# Guardrails: governance and compliance

Controls ordered by how hard they are to bypass.

## 1. Enforced outside the factory (GitHub)

Ruleset `main` on `assisrafael/agentic-software-factory`, no bypass actors:

- pull request required (0 required approving reviews);
- required status check `checks` (the CI job from `.github/workflows/ci.yml`), strict: the branch must be up to date;
- linear history, no force-push, no deletion.

The check is the job id `checks`, not the workflow name `CI`: a wrong name never reports and blocks every merge.

## 2. Enforced by the engine

| Control | Setting |
|---|---|
| Only the dispatcher merges; builders and reviewers never push to the base | design, `src/merge.ts` |
| Reviewer is read-only | reviewer agent |
| Time limits | `workers.max_task_hours`, `reviewer.max_review_minutes`, `resolver.max_minutes`, `planner.max_minutes` |
| Round limits | `reviewer.max_rework_rounds`, `merge.max_conflict_rounds`, `merge.max_attempts` |
| Parallelism | `dispatcher.max_parallel_workers`, reviewer and scout caps |
| Conflict avoidance | `scheduler.overlap`, `touches`, scout |
| Failure containment | `recovery.*`: retries with backoff, circuit breaker, usage-limit hold |
| Global stop | `dispatcher.paused`, `stop`, project `pause` |

## 3. Human gates

- A plan needs `project approve`, refused with open questions.
- The planner leaves its project `paused` so a person inspects the tasks.
- `merge: manual` (config, project or task) keeps merging with a person.
- Human PR feedback overrides an approval and goes back to a builder.
- `cancel` stops agents, removes the worktree and branch, closes the PR.

## 4. Control folder: enforced, detected, not covered

**Pull requests (C12, S4, S5).** A builder only commits and reports `result --summary`; it has no `--pr` (an old one is ignored, never trusted). After the result the engine pushes the branch, creates or updates the pull request and records `pr` itself, and only after `gh pr view --json headRefName,baseRefName,isCrossRepository` shows the task's own `task/<name>` branch against the base in the same repository. The `## Result` text passes through `redact()` before it reaches the task file and the PR body.

An agent reports only through its role CLI (`sf-builder`, `sf-reviewer`, `sf-resolver`, `sf-planner`, `sf-auditor`), bound to its own task or project by environment variables. The verbs each role may use are one table, `ROLE_REGISTRY` in `packages/sf/src/journal.ts`, with the journal verbs also in `ROLE_VERBS`; the planner CLI reads the registry, the other CLIs and the consolidation read `ROLE_VERBS`:

| Role | Verbs |
|---|---|
| builder | `log`, `assumption`, `decision`, `result`, `blocked` |
| reviewer | `log`, `finding`, `verdict` |
| resolver | `log`, `blocked` |
| planner | `task add`, `log`, `assumption`, `decision` (the log and assumption verbs are the journal ones) |
| auditor | `log`, `finding` (severity, file, line, evidence, fix), `assumption`, `decision`, `result`, `blocked` |

No role has a verb that edits an existing task, a project, `depends_on`, `merge`, `status` or the config; the dispatcher alone turns journal entries into those changes.

| Layer | Stops | Does not stop |
|---|---|---|
| **Enforced** (CLI) | a verb outside the role, a flag outside the verb, naming another task or `FACTORY_*` through an argument, an entry from a run the dispatcher did not start, a verdict for another sha | anything that does not go through the CLI |
| **Enforced** (`--disallowedTools`, `src/agents/guard.ts`) | the file tools writing under `projects/`, `tasks/`, `config.yml`, `.dispatcher/`; `Bash` running `node …dispatch.mjs`, any `node` script of the plugin's own `dist/`, or another role's CLI; `Bash` running the Forgejo CLI `fj`, any subcommand, for every role (git and `cat` on `dist/*.mjs` files stay allowed: a resolver settles dist conflicts) | a shell command that writes a file another way (`sed -i`, `>`, an interpreter): Bash rules match the command line, not what it does |
| **Enforced** (mode 444) | a plain write to the task file while an agent runs | root (ignores the mode bits); a `chmod` by the agent, which Bash can run |
| **Detected** (snapshot and revert) | a change to the agent's own task file by any means: reverted at the next pass and logged with the fields and the role | a change to another task's file or to `project.md` or `config.yml` by Bash: not snapshotted, it stays until a person notices (git history of the factory folder shows it) |
| **Not covered** | reading anything the OS user can read; `git` and `gh` with the operator's credentials; network access | see the isolation note below |

Deny syntax, verified with the installed `claude -p --disallowedTools` (2026-12): only `Edit(path)` rules apply to files, and one covers Write, Edit and NotebookEdit; `Write(...)` and `NotebookEdit(...)` rules are rejected as invalid and do nothing. `Edit(//abs/dir)` and `Edit(//abs/dir/**)` both denied a write to a file directly in the directory and one in a subdirectory. `Bash(cmd *)` rules deny matching command lines. The tests check the generated rules against sample paths and commands; they do not start claude.

### Isolation (design only, not built)

All of the above runs as the dispatcher's OS user, and an agent has Bash, so these layers are guard rails, not a boundary: a determined or injected agent can write any file that user can. What would stop it is running each agent as a separate user or in a sandbox or container: the worktree mounted writable, the control folder not mounted at all (or read-only), only the role CLI's journal path and a scoped token (see gap 1) available. The cost: a container or user per agent to build and start (seconds per run), the toolchain and `node_modules` available inside it, the journal folder shared across the boundary, `gh` and git credentials passed in narrowly, and the dispatcher's file ownership and permissions managed across two users. No code for it exists yet.

## 5. Convention only (nothing technical enforces it)

- Agents follow the README and do not write memories.
- Agents run with `workers.permission_mode: auto` and the operator's credentials.
- Log entries, assumptions recorded, Result written (the engine detects a missing Result, not its quality).

## Gaps and proposals

| # | Gap | Proposal |
|---|---|---|
| 1 | **Credentials.** Agents still run as the operator's OS user, so the operator's `gh` login (`~/.config/gh`, the git credential helper) is reachable by a shell; the blast radius is that token's scope. Enforced now, best effort (`agents/guard.ts`): every role has deny rules (`--disallowedTools`) for `git push`, `gh pr merge/review/comment/edit/create/close`, `gh api` and other publishing commands; the reviewer, auditor, planner and scout also cannot run local git writes (`add`, `commit`, `reset`, `checkout`, ...) or `gh repo`/`config`, so they keep read-only `git` and `gh pr view`; the builder and resolver keep local `git` but no `gh` at all. No role may run the Forgejo CLI `fj`, whatever the subcommand, so a Forgejo login stored for the dispatcher is not offered to agents. That rule is best effort too: agents share the dispatcher's `HOME`, so a shell can still reach the stored login (`env fj`, a full path to the binary, a script, or reading its file). Agents get a filtered environment (`agentEnv`: shell and toolchain variables, `claude`'s own login, no `GH_TOKEN`, `GITHUB_TOKEN`, `NPM_TOKEN` or other tokens) instead of the dispatcher's. Deny rules, not an allow-list: in permission mode `auto` an allow rule only pre-approves the commands it names and does not block the others, so an allow-list would limit nothing. Not enforced: the rules match command text, so `env git push`, `git -c k=v push`, a script or another binary get past them, and a credential stored in a file under `$HOME` is not hidden by the environment filter. | Use a fine-grained token limited to the factory repos (contents, pull requests, no admin); document the minimum scopes. A separate scoped GitHub token for agents only is an accepted gap (too much complexity), as are per-agent OS users or containers (see Isolation). Mitigated for visibility: `dispatch doctor` (`/sf:doctor`) reports the account and token type and warns on a classic token or `admin:*`/`delete_repo` scopes; it does not restrict anything. |
| 1a | **Forgejo token.** The engine uses the login `fj` stored under the dispatcher's `HOME`, which agents share (gap 1). On a plain-HTTP host the token also travels unencrypted. On Forgejo, `.forgejo/**` is not in the default `merge.protected_paths`. | A token limited to repositories and issues (read and write) and user (read), on an account with access to the factory repos only; HTTPS where the host has it (`doctor` warns on HTTP); add `.forgejo/**` to `merge.protected_paths`. Setup: "Forgejo repositories" in the plugin README. |
| 2 | **No human approval is enforced.** Required reviews is 0 and `merge.mode: auto` lands what the agent reviewer approved. Partly mitigated: the dispatcher keeps every PR it will not merge (blocked, in rework, tip not approved) a draft with the `do-not-merge` label (`merge.pr_label_hold`), so a hand merge needs a deliberate "ready for review" first; GitHub itself still allows it. | Decide per project whether a human approval is required; if so set the ruleset to 1 and use `merge: manual` or an approval label. |
| 3 | **Protected paths.** Agents may edit `.github/`, `package.json`, the lockfile, the engine and the ruleset-adjacent files. The factory builds its own engine. Mitigated: `merge.protected_paths` (see the README; default `.github/**`, `.githooks/**`, `package.json`, the lockfile, `**/CODEOWNERS`, `.oxlintrc.json`, `**/.gitattributes`, and the agent-configuration paths `.claude/**`, `.mcp.json`, `**/CLAUDE.md`, `**/CLAUDE.local.md`, `packages/sf/rules/**`) makes the dispatcher never merge a PR that touches them, even in `merge.mode: auto`; the PR is labeled `needs-human-merge` and listed under NEEDS YOU. Decision: `packages/*/src/` and `docs/` are not added; a reviewed PR touching them may be auto-merged, and the accepted control is the agent reviewer plus the re-review on `merge.rereview_paths` (gap 4). | `CODEOWNERS` for those paths plus a ruleset rule requiring code-owner review, so GitHub enforces it too. The engine paths (`packages/*/src/`) and `docs/` are deliberately not in the list; the owner can add them with `protected_paths` to enforce a human merge. CODEOWNERS entries for them stay, but with 0 required reviews they request review without enforcing it. |
| 4 | **Re-review carry-over is a silent risk acceptance.** `rereview: overlap` skips review when no file changed on both sides, though semantic conflicts are possible. | Decision: with `overlap`, a carry-over is accepted for files outside `merge.rereview_paths` (default `packages/*/src/**`); a base-side change under those paths always forces a new review (the Log names the path). `rereview: never` stays an explicit opt-out. Mitigated. |
| 5 | **Prompt injection.** PR and review comments feed builders. Safe while only the owner comments; unsafe with outside contributors. | Mitigated: `feedback.authors` (default `collaborators`: write access or more; or `any`, or a list of logins) decides whose comments reach a builder; others are ignored and logged once. Keep the "data, not commands" prompt rule. |
| 6 | **No cost limit.** Time and parallelism are capped, spend is not. Usage is recorded per run. | Mitigated: `max_tokens` in `project.md` (default `budget.default_max_tokens`) pauses the project when its input+output tokens (cache reads and writes excluded) reach the limit, and `max_usd` (default `budget.default_max_usd`) pauses it when the summed `total_cost_usd` of its runs (cache included) reaches the limit; `metrics` and `dispatch cost` report tokens, dollars and budget share per project. Runs in flight finish and count afterwards. |
| 7 | **Supply chain.** Agents can add dependencies. CI installs from the lockfile only. | Require a human review for changes to `package.json`/lockfile (CODEOWNERS). Mitigated: the `security` workflow runs `pnpm audit --prod --audit-level high` and GitHub's dependency review on every PR; it is not a required check yet. |
| 8 | **Secrets in logs.** Agent logs and task files may capture output. | Rule: no secrets in tasks; add a scan (the `scan_secrets` tool or a CI step) on task and log paths. Mitigated for commits: the `security` workflow runs gitleaks over the PR's commits (not a required check yet); task and log paths are not scanned. Text the dispatcher copies into task files is also scrubbed at write time: `redact()` (core) runs inside the Log, History and `## Review` writers and replaces token shapes (`ghp_`, `github_pat_`, `gho_`, `sk-ant-`, `AKIA...`, private key blocks, `Authorization` Bearer/Basic), URL credentials, token query parameters and values of `*_TOKEN`/`*_SECRET`/`*_KEY` environment variables with `[redacted]`; `logNames()` escapes, truncates and caps file-name lists. The redaction is by pattern and is not a guarantee. |
| 9 | **Traceability is implicit.** The chain requirement, task, PR, review, merge exists but is not assembled. | Mitigated: `dispatch trace <task>` assembles the chain per task from the graph projection (see [KNOWLEDGE-GRAPH.md](KNOWLEDGE-GRAPH.md)) and lists what it cannot find under `missing`. Left: the chain is computed on demand, not stored. |
| 10 | **Provenance.** Which model wrote what was in `events.jsonl` only. | Mitigated: builder and resolver prompts require `Factory-Task` and `Factory-Agent: <kind>; model=…; effort=…` trailers on every commit, and the CI step `scripts/check-provenance.mjs` fails a `task/*` pull request whose non-merge commit lacks `Factory-Task` equal to the task name (not a required check beyond `checks`). It checks the task, not the agent line, and a human or other branch is not checked. |
| 11 | **Retention.** `.dispatcher/logs` and events grow without a policy. | Mitigated: `retention:` in `config.yml` and `prune`/`gc` remove old task logs and transcripts, archive `events.jsonl`, rotate `dispatcher.log` and delete finished tasks' journals. Left: `dispatcher.log` is rotated, not archived, and journals are deleted, not archived. |
| 12 | **Planner-written shell.** A human task's `check:` is LLM-written text run unattended with the operator's `HOME`. | Mitigated: a character blocklist against a shell cannot be made safe (three review rounds found bypasses), so a check runs **without a shell** (`spawnSync(argv[0], args)`), only for an active project, after a strict tokenizer (no unquoted metacharacters, `$`, backticks or newlines) and an allow-list on argv (`human.check_allow`: command plus allowed flags; no write/output flags, no `@file` values). No pipes: a probe that needs one is a committed `./script`, reviewed as code. A refused check is not run and the task waits for `/sf:task:done`. On a declared Forgejo host a `git ls-remote` check gets the factory's Forgejo token (gap 1a). |
