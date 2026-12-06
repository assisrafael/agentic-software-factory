---
id: SBUX
status: active
priority: medium
repos: [.]
merge: auto
---

# sidebar-ux

## Goal
The sidebar (and `watch.mjs`, for where the mod does not load) lets a person run the factory without leaving it, with no LLM calls:
- act on a project from its overlay (approve, resume, pause, close), with a confirm;
- see every PR held for a human (`merge: manual` or protected paths) with its CI state and review verdict, and release it with a MERGE button that queues it for the dispatcher;
- add a task from a form (title, description, project or ad hoc, `overlap`, priority);
- get a notification when a task blocks, a review finishes or a human task needs you;
- see cost and burn (dollars per project and per day against the budget);
- read a task as a timeline of events, not only the last Log line;
- see what a waiting task waits for (a dependency view);
- see at a glance what needs you: the attention list grouped by the action it asks for (merge, close, review), each entry opening its task or PR in one click, and a count badge that stays visible when the list is folded;
- understand a task from its overlay: the last review's findings and the cost and tokens per run;
- change a task's or project's priority and merge mode from the overlay (the same field change as `task set`, not a text edit);
- look back: a weekly summary of what shipped (tasks done, PRs merged, cost, first-pass approval) and the cost per project over time.
Each action uses the same CLI command a person would type, and refuses what the command refuses.

## Non-goals
- Any LLM call in the sidebar, including "improve my description" or summaries.
- Merging outside the dispatcher: no `gh pr merge` from the mod.
- Changes to the planner, reviewer or builder.
- Editing the text of a task or project from the UI; only actions and single-field changes (priority, merge mode).
- Mirroring the sidebar redesign (section headers, progress bar, status grid, Next section, colours) in `watch.mjs`: not until the sidebar's look is validated. The two views serve different purposes (an acting panel and a read-only fallback) and may diverge; the parity test keeps only the data sections in step (SBUX-0035).
- Snoozing attention items, a files-changed view, holding or releasing a single task, project budgets from the UI, and a recent-merges list: asked about and not chosen.

## Milestones
1. **Actions plumbing, project actions and the sidebar basics.** The shared action path in `view.ts` (as `OVERLAY_ACTIONS` for tasks), the project overlay with the buttons valid for each project status, a confirm for every action, and the refusal of a task with a live agent. Also the basics of the sidebar itself, already written as tasks by hand: SBUX-0001 (dispatcher buttons without keys, and a toggle for closed projects) and SBUX-0002 (compact log lines with a clickable task ID, time or date, short PR links). No dependency. The planner does not write these two again.
2. **Merge queue.** A CLI command `task merge <task>` that releases an approved, held task so the dispatcher lands it on its next pass with its usual checks; the held-PR list in the sidebar (CI state, review verdict, why it is held) and the MERGE button. Depends on 1 for the plumbing.
3. **Add-a-task form.** A form calling `task add` with `overlap` and `merge`. Depends on 1 and on FHD-0038 (`task add` accepts `overlap` and `merge`). The mod's input widgets decide how far the form can go; a first version may take only title and project and fall back to the CLI for the rest.
4. **Notifications.** A toast on blocked, review finished and human-task-needs-you, from the event file and state changes. Depends on 1.
5. **Cost and burn, timeline, dependency view.** Read-only views: dollars per project and per day against `max_usd`, a per-task timeline from the Log and events, and what each waiting task waits for (the graph projection). Depends on 1.
6. **Attention and overlay detail.** The attention list grouped by action with direct links and a count badge, and the overlay facts for the last review findings and the cost and tokens per run. Depends on 1.
7. **Field controls.** Priority and merge mode buttons in the task and project overlays, running `task set` and its project counterpart, with a confirm and the live-agent refusal. Depends on 1.
8. **Looking back.** The weekly summary and the cost-per-project trend, read-only, from the events and the cost data. Depends on 1.
9. **Parity and docs.** Every action also works from `watch.mjs` or the CLI where the mod does not load (claude-box); README and the overlay documentation match. Last.

## Repos and stack
This repository: TypeScript and React (Ink) in `packages/sf/hooks/register.tsx`, data and actions in `packages/sf/src/view.ts` (built to `dist/view.mjs`), the new `task merge` command in `packages/sf/src/` (human-only per CODEOWNERS, not in `merge.protected_paths`), tests in `packages/sf/test/` and `hooks/register.test.tsx`. The mod only loads where plugin hooks are allowed.

## Decisions
- Name `sidebar-ux`, id `SBUX`, priority `medium`, `merge: auto`: chosen by the user. Medium so FHD and ASY go first. Auto, because none of it touches the default protected paths.
- Scope is all seven ideas from the discussion (project actions, merge queue, add-a-task form, notifications, cost and burn, timeline, dependency view): chosen by the user, with more ideas still to come.
- MERGE queues the merge for the dispatcher through a new `task merge` command: chosen by the user. The dispatcher lands it with its usual label, base sync and bookkeeping; the sidebar never calls `gh pr merge`.
- Project actions live in the project overlay, with the buttons valid for the project's status, not on the row: chosen by the user.
- All actions are deterministic and call existing commands (or the one new `task merge`); no LLM call: from the discussion. An "improve my description" button is out of scope.
- Every action confirms (as CANCEL does) and refuses a task with a live agent: from the discussion.
- Milestone order puts the plumbing first and the read-only views last, because a read-only view cannot cause a bad state change: my choice.

- SBUX-0001 and SBUX-0002 were filed by hand before approval (the dispatcher buttons and closed-projects toggle, and the compact log lines): chosen by the user. They belong to milestone 1, and the planner writes the rest of the milestones around them without duplicating them. Also from the user: the overall progress bar over open work only is the ad hoc task T00001, not part of this project.
- The `d done` toggle for finished tasks goes away (SBUX-0001): showing finished tasks is not useful to the user; closed projects are shown instead.

- Scope grew after an interview with the user: attention (group by action, direct links, count badge), overlay detail (last review findings, cost and tokens per run), field controls (priority and merge mode), and looking back (weekly summary, cost per project over time). Chosen by the user. The user wants to find out about finished or blocked work by looking at the sidebar, so the badge and the toasts (milestone 4) serve that.
- Editing is actions only: no free text editing. Priority and merge mode are single-field changes through `task set` (FHD-0010), counted as actions because they are what a person would type: chosen by the user.
- Not chosen, so out of scope: snooze, files changed, hold and release, project budgets, recent merges.

## Open questions
- [x] More ideas: gathered by interview and recorded in Goal, Milestones and Decisions.

## History
- 2026-12-05 10:50 status: planning
- 2026-12-05 10:50 planner started
- 2026-12-05 10:52 planner wrote 21 task(s) (SBUX-0003-shared-project-action-path-in-view-ts-with-live .. SBUX-0023-readme-and-overlay-documentation); project paused: inspect the tasks, then `project resume SBUX`
- 2026-12-05 11:08 status: active
