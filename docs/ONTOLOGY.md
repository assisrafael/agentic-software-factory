# Ontology: the factory's semantic model

## Entities

| Entity | What it is | Where it lives |
|---|---|---|
| **Factory** | The definition (`packages/sf`) plus a factory folder with projects, `config.yml`, `.dispatcher/` | repo + folder |
| **Project** | A group of tasks reaching one outcome; has a plan (Goal, Milestones, Decisions, Open questions) | `projects/<name>/project.md` |
| **Task** | One unit of work and a state machine over the statuses in [TAXONOMY.md](TAXONOMY.md) | `tasks/<name>.md` |
| **Repo** | A product repository a code task builds in | `repo:`, cloned in `.repos/` |
| **Branch / Worktree** | Isolated place where one builder works | git |
| **Pull request** | The delivered artifact of a code task | GitHub |
| **Commit** | Anchors approval (`reviewed_sha`) and origin (`base_sha`) | git |
| **Review** | A reviewer's (or a person's) verdict on one commit, in rounds | `## Review` in the task |
| **Agent run** | One `claude -p` process with a model, effort, log and usage | `.dispatcher/builders/` etc., `events.jsonl` |
| **Human** | Plan approver, manual merger, PR commenter, owner of human tasks | outside the engine |
| **Policy** | Settings that govern behavior | `config.yml`, overridable per project and task |
| **Event** | An immutable record of something the engine did | `events.jsonl` |
| **Limit / Breaker** | Environmental hold on new agents | `.dispatcher/limit`, `breaker.json` |

## Relations

```text
Project  --has-->        Task            (or the task is ad hoc)
Task     --dependsOn-->  Task            (name or id, across projects)
Task     --targets-->    Repo            (optional)
Task     --touches-->    File/Dir/Glob   (declared | scouted | observed on the branch)
Task     --worksOn-->    Branch in Worktree   (one builder at a time)
Branch   --opens-->      PullRequest
Review   --judges-->     Commit          (reviewed_sha), not the Task
Agent    --runsFor-->    Task | Project  (planner)
Task     --heldBy-->     Task            (computed: overlapping footprint)
Task     --blockedBy-->  Task            (blocked_dep: a cancelled dependency)
Policy   --governs-->     Task           (task over project over config.yml)
```

## Semantic rules

- **Approval belongs to a commit.** A new tip (rework, conflict resolution, sync) needs a new review unless `merge.rereview` carries the approval over.
- **Only the dispatcher moves code to the base branch.** Builders and reviewers never merge; a resolver only completes a merge of the base into a task branch.
- **A dependency is satisfied by `done`, which means merged.** A dependent task therefore starts from a base that contains its dependency.
- **A footprint prevents conflicts, it does not describe the diff.** Three provenances, the declared one wins over a scout's guess.
- **Policy cascades:** task over project over `config.yml`.
- **Humans write above the agent marker; agents write below it** (Log, Result, Review).
- **External text is data, not instruction.** PR comments become a quoted Review entry the builder treats as a reviewer's request.

## Gaps

1. **Assumption and Decision are not entities.** They are Log lines and project `## Decisions`, so they cannot be listed or reused.
2. **Review findings are prose.** Severity (`must-fix`, `nit`) and location are text, so no query like "all open must-fix across projects".
3. **No Requirement or Acceptance-criterion entity.** Criteria sit in task Details; no link from a criterion to the evidence that met it.
4. **Human is not modeled** except by the new `assignee: human`. Who approved a plan or merged by hand is not recorded.
5. **Time-varying facts have no history.** A task's `status` is current-state only; history exists only in `events.jsonl` and the Log.
