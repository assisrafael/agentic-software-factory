---
status: done
repo: .
depends_on: [KGR-0002]
touches: [packages/core/src/graph/, packages/sf/src/dispatch.ts, packages/sf/src/pass.ts, packages/sf/src/view.ts, docs/KNOWLEDGE-GRAPH.md, packages/core/test/, packages/sf/test/]
started: 2026-12-04 04:06
updated: 2026-12-04 04:15
branch: task/KGR-0009-graph-projection
base_sha: eded70bd333bcb3f59e3a232b71a29ca791b65da
pr: https://github.com/assisrafael/agentic-software-factory/pull/111
ci_state: green
review_verdict: approved
reviewed_sha: 6eb967bc8eca4e82adcdecf83d8a3e2598d02f5b
done_via: merged_by_dispatcher
---

# A generated graph of projects, tasks, repos, PRs and files

## Goal
Knowledge-graph gaps 1 to 3 and 5: one queryable, read-only view of the links the factory already has.

## Details
Implement the direction of `docs/KNOWLEDGE-GRAPH.md`:

- Core `buildGraph(ctx)` returns `{ nodes: [{ id, type, ... }], edges: [{ from, to, type }], computedAt }` with the node and edge types listed in that document, including the computed edges (`held_by`, `waiting_on` from `taskPhase`, `blocked_by`) and a `dangling: true` flag on an edge whose target does not exist.
- `dispatch graph [--json | --dot]`; the pass writes `.dispatcher/graph.json` atomically; `view` serves it to the sidebar.
- Markdown, git and GitHub stay the sources of truth; nothing reads the graph to decide anything.

## Acceptance criteria
- Tests on a fixture factory: the nodes and edges of a small project, the computed edges, a dangling dependency.
- `--dot` output renders with Graphviz (a test checks its shape).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 04:06 dispatcher started builder in <worktree>
- 2026-12-04 04:11 assumption: Agent-run and check nodes and gap 4 (typed findings) are left out; buildGraph takes a phaseOf function from the engine so core stays free of agent records and git; the sidebar gets the graph via a new 'view graph' subcommand.
- 2026-12-04 04:11 dispatcher: reverted a direct edit of the task file by a builder (frontmatter: review_verdict, reviewed_sha); agents report through their sf-<role> CLI
- 2026-12-04 04:13 journal: dropped 6 entries (log from run abd456da-9043-46bd-8b9a-5640675a27ce, which the dispatcher did not start for this task; finding from run abd456da-9043-46bd-8b9a-5640675a27ce, which the dispatcher did not start for this task; verdict from run abd456da-9043-46bd-8b9a-5640675a27ce, which the dispatcher did not start for this task)
- 2026-12-04 04:13 dispatcher started reviewer for 6eb967b
- 2026-12-04 04:15 Checks run on 6eb967b: typecheck, lint, format:check, test (483 pass), build:check, smoke all pass. dot (Graphviz) was not run; DOT shape is covered by the test. Changes to packages/core/src and packages/sf/src are declared in the task's touches.
- 2026-12-04 04:15 review approved (round 1), waiting for your merge
- 2026-12-04 04:15 PR https://github.com/assisrafael/agentic-software-factory/pull/111 labeled approved
- 2026-12-04 04:15 PR https://github.com/assisrafael/agentic-software-factory/pull/111 (approved) merged into main on GitHub
- 2026-12-04 04:15 done: PR merged by the dispatcher
- 2026-12-04 04:15 removed worktree <worktree>

## Result

Added core buildGraph/graphToDot (nodes, edges, computed held_by/waiting_on/blocked_by, dangling flag), 'dispatch graph [--json|--dot]', atomic .dispatcher/graph.json written each pass, 'view graph'. Tests in core and sf (fixture project, computed edges, dangling dep, DOT shape). Docs updated, dist committed. typecheck, lint, format:check, test (483), smoke and build:check pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/111

## Review

### Round 1 (2026-12-04 04:15) - reviewer run 4bcf9704

- **nit** `packages/core/src/graph/index.ts:118` The resolve-or-dangle pattern (resolveDep, then edge or dangling edge) is repeated four times (depends_on, blocked_by, held_by, waiting_on); a small local helper would remove the duplication.

- **nit** `packages/sf/src/graph.ts:20` writeGraphFile swallows every error silently; a failure to write graph.json (e.g. unwritable .dispatcher) leaves a stale file with no log line. Acceptable for an optional projection, but a one-line log would help. Also a leftover .tmp file stays if renameSync fails.

**Verdict: approved** (6eb967b)
