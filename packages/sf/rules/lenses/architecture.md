# Architecture lens

Review the high-level design of the repository, not its lines. Check each area and record only what you can point to.

- **System structure**: module and package boundaries, layering, dependency direction (do lower layers import higher ones?), import cycles, a "god" module everything depends on, responsibilities spread over several places or mixed in one.
- **Communication inside the system**: how modules, processes, queues, APIs and shared databases talk to each other; tight coupling (shared internals, shared tables, hidden ordering), contracts that are implicit or unversioned, and failure handling at each hop (errors swallowed, no fallback, no backpressure).
- **Data and state**: where each kind of data lives, who owns it and who may write it, duplicated sources of truth, consistency between stores, caches without invalidation, schema and data migrations (are they ordered, repeatable, reversible?), state kept in memory or on local disk that a restart loses.
- **Scalability and resilience**: single points of failure, bottlenecks (a global lock, one serial worker, unbounded queues or memory), retries without limits or backoff, missing timeouts, no idempotency, and observability (logs, metrics, traces, health checks) enough to see a failure.

## Evidence

- A design trait is shown by pointing to the files, imports, configuration or call paths that create it (for example the two modules that import each other, or the one writer of a table). Name them as `file:line`, or as a folder or the whole repository when the trait spans many files.
- An absence (no timeout, no migration plan, no health check) is shown by what you searched and did not find: say where you looked (folders, keywords, configuration) and what the closest existing thing is. Do not claim an absence from a single quick search.
- Say what breaks or becomes hard because of it. A preference or a different style is not a finding.

## Out of scope

Low-level findings belong to the gardener, not to this audit: dead code, unused imports or variables, typos, formatting, small duplications, naming nits. Do not record them. Security weaknesses belong to the security lens.

## Severity

- **critical**: a design that already causes or will certainly cause data loss, corruption or a total outage, for example two writers to the same data with no coordination.
- **high**: a design likely to cause an outage or to block change, for example a single point of failure, an import cycle across core packages, or a hop with no timeout on a critical path.
- **medium**: a design weakness that raises cost or risk over time but has a workaround, for example coupling through a shared table or an unversioned contract.
- **low**: a minor structural flaw with a limited reach, for example a misplaced module or a small boundary leak.
- **info**: an observation or a trade-off worth knowing that needs no change now.

Rank each finding by how likely it is to cause an outage or to block change, and by how much of the system it touches.
