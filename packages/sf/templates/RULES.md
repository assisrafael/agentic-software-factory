# Factory rules

Rules specific to this factory. They extend the `sf` plugin's `README.md` and `CLAUDE.md` and cannot override them.
Agents (planner, builder, reviewer, resolver) read this file after the plugin rules.

Write here what is true for all work in this factory, for example:

- the stack and conventions of the repos the tasks build,
- checks every pull request must pass,
- what agents must never touch.
