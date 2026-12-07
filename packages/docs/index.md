---
layout: home
hero:
  name: Agentic Software Factory
  text: From idea to merged pull request
  tagline: Describe what you want built. Background Claude agents plan it, build it, get it reviewed and merge it. Ships as the `sf` Claude Code plugin.
  actions:
    - theme: brand
      text: Start the tutorial
      link: /tutorial
    - theme: alt
      text: How-to guides
      link: /guides/
    - theme: alt
      text: Reference
      link: /commands
features:
  - title: From idea to merged pull request
    details: Turn a concept into a draft project plan after a short interview, approve it, and the planner writes the tasks. A dispatcher starts agents on the tasks that are ready, a reviewer examines each branch, and approved pull requests are merged.
  - title: Guardrails built in
    details: A read-only reviewer examines every branch before it merges. Pull requests that touch protected paths are never merged by the dispatcher. Projects can have a token or dollar budget, and a step only a person can do becomes a human task that agents never start.
  - title: Plain markdown in git, nothing to run
    details: Tasks and projects are markdown files in git. The dispatcher is a plain Node script with no dependencies and no LLM in the scheduling, so there is no framework or service to run.
---

## Your first step

Install the plugin, scaffold a factory folder and run your first project: [start the Tutorial](/tutorial).

## How it works

![The workflow from idea to merged pull request: you describe a concept, the plan command drafts a project plan, you approve it, the planner writes the tasks, builders and reviewers work each task, and approved pull requests are merged.](/diagrams/workflow.svg)

*Eight steps from a concept to a merged pull request.*
