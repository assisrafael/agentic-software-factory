---
description: ‹task name› — Bring the base branch into a task's branch and PR now, with a resolver for any conflicts.
argument-hint: <task name>
---

# Resolve a task's merge conflicts

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input (`$ARGUMENTS`): a task name (the file name without `.md`, e.g. `SF-0002-core-package-scaffold`) or its id prefix. If none is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status` and offer the tasks in `review`. Only run this when the user typed the command or explicitly asked to resolve that task.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs status`. If the dispatcher is not running, say that a conflict resolution finishes only while it runs (it collects the resolver, pushes the branch and queues the new review) and suggest `/sf:dispatcher:start`; still continue if the user wants.
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs resolve <task>`. It merges the base branch into the task's worktree. A clean merge is pushed to the PR at once; a conflict starts a resolver (result in `.dispatcher/logs/<task>.resolve.out.json`, transcript in `<task>.resolve.<run>.jsonl`, or `task logs <task> --kind resolve`). It refuses if the task is not in `review`, has a resolver or reviewer running, a merge already in progress or uncommitted changes in its worktree: report the reason and stop.
3. Reply in two lines: what it did (already up to date, merged cleanly and pushed, or resolver started for which files), and that the new tip gets a new review and the `approved` label comes off until it is approved again.
