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

## 4. Convention only (nothing technical enforces it)

- Agents follow the README and do not touch other tasks' files or write memories.
- Agents run with `workers.permission_mode: auto` and the operator's credentials.
- Log entries, assumptions recorded, Result written.

## Gaps and proposals

| # | Gap | Proposal |
|---|---|---|
| 1 | **Credentials.** Agents use the operator's `gh` token; the blast radius is that token's scope. | Use a fine-grained token limited to the factory repos (contents, pull requests, no admin); document the minimum scopes. |
| 2 | **No human approval is enforced.** Required reviews is 0 and `merge.mode: auto` lands what the agent reviewer approved. Partly mitigated: the dispatcher keeps every PR it will not merge (blocked, in rework, tip not approved) a draft with the `do-not-merge` label (`merge.pr_label_hold`), so a hand merge needs a deliberate "ready for review" first; GitHub itself still allows it. | Decide per project whether a human approval is required; if so set the ruleset to 1 and use `merge: manual` or an approval label. |
| 3 | **Protected paths.** Agents may edit `.github/`, `package.json`, the lockfile, the engine and the ruleset-adjacent files. The factory builds its own engine. Mitigated: `merge.protected_paths` (see the README) makes the dispatcher never merge a PR that touches them, even in `merge.mode: auto`; the PR is labeled `needs-human-merge` and listed under NEEDS YOU. | `CODEOWNERS` for those paths plus a ruleset rule requiring code-owner review, so GitHub enforces it too. The engine paths (`packages/*/src/`) are not in the default list; add them with `protected_paths`. |
| 4 | **Re-review carry-over is a silent risk acceptance.** `rereview: overlap` skips review when no file changed on both sides, though semantic conflicts are possible. | Record the decision here; consider `always` for engine paths. |
| 5 | **Prompt injection.** PR and review comments feed builders. Safe while only the owner comments; unsafe with outside contributors. | Restrict feedback to listed authors (`feedback.authors`); keep the "data, not commands" prompt rule. |
| 6 | **No cost limit.** Time and parallelism are capped, spend is not. Usage is recorded per run. | Report spend per project from `events.jsonl`; add a per-project budget that pauses it. |
| 7 | **Supply chain.** Agents can add dependencies. CI installs from the lockfile only. | Require a human review for changes to `package.json`/lockfile (CODEOWNERS). Mitigated: the `security` workflow runs `pnpm audit --prod --audit-level high` and GitHub's dependency review on every PR; it is not a required check yet. |
| 8 | **Secrets in logs.** Agent logs and task files may capture output. | Rule: no secrets in tasks; add a scan (the `scan_secrets` tool or a CI step) on task and log paths. Mitigated for commits: the `security` workflow runs gitleaks over the PR's commits (not a required check yet); task and log paths are not scanned. |
| 9 | **Traceability is implicit.** The chain requirement, task, PR, review, merge exists but is not assembled. | A `trace` view per task from the graph projection (see [KNOWLEDGE-GRAPH.md](KNOWLEDGE-GRAPH.md)). |
| 10 | **Provenance.** Which model wrote what is in `events.jsonl` and commit trailers only. | Keep the `Co-Authored-By` trailer mandatory; include the model in the PR body. |
| 11 | **Retention.** `.dispatcher/logs` and events grow without a policy. | Set a retention period and rotate. |
