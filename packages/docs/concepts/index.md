# Concepts

The factory turns an idea into merged code with a team of AI agents and a dispatcher that keeps them in order. This page explains the parts and how they fit together. For the exact rules, see the [Rules reference](/concepts/rules); for the commands and settings, see [Commands](/commands) and [Config](/config).

## Projects

A project is a goal that is too big for one change, such as "add a docs site". It lives in its own folder and holds a plan (what you want, what you do not, the milestones) and the tasks that carry the plan out. You start from a short concept, answer a few questions, and approve the plan. Only an active project gets new work, and you can pause, resume or close it at any time.

## Tasks

A task is one small, checkable piece of work, written as a file in its project. It says what the goal is, gives the details, and lists acceptance criteria that tell an agent when it is finished. A task can depend on other tasks and starts only when they are done. Most tasks change code in a repository, but a task can also be research, writing, or a step only a person can do.

## Statuses

Every task has one status that says where it stands:

- **todo**: waiting to be picked up, once its dependencies are done.
- **doing**: a builder is working on it.
- **review**: the work is ready and a reviewer is examining it.
- **done**: the work is merged. This is final.
- **blocked**: something stopped it, and a person decides what happens next.
- **cancelled**: a person stopped it. This is final.

![Task lifecycle: a task moves from todo to doing when a builder starts, to review when the builder reports, and to done once the reviewer approves and the pull request is merged. Requested changes send it back to todo. A task that cannot proceed becomes blocked until a person retries it, and a person can cancel any unfinished task.](/diagrams/lifecycle.svg)

## The agents

The dispatcher is a plain program that watches the tasks and starts an agent for each stage. Each agent has one job and a narrow set of permissions.

- **Planner**: reads an approved project plan and the code it targets, and writes the tasks. It does not change code.
- **Builder**: takes one task, works on its own branch, runs the checks and reports what it did. It never merges.
- **Reviewer**: reads the builder's branch without changing it and either approves it or asks for changes with findings the builder then fixes.
- **Resolver**: steps in when a branch conflicts with changes that landed in the meantime, and finishes the merge so the task can be reviewed again.

You stay in charge: you approve plans, and you choose whether approved pull requests are merged by the dispatcher or by you. The [guide on cost, safety and merging](/guides/cost-safety-merging) shows how, and [Unblock and recover](/guides/unblock-and-recover) covers blocked tasks.
