// The dashboard's data and actions, shared by the terminal dashboard (watch.ts) and the
// Claude Code mod (mods/dispatcher-status), so both show the same thing.
//
//   node src/view.ts json     the view as JSON
//   node src/view.ts graph    the graph projection (.dispatcher/graph.json) as JSON
//   node src/view.ts pause | resume | start | stop      -> { "message": "..." }
//   node src/view.ts task <name | id prefix>             one task file, read-only -> DetailView or { "error" }
//   node src/view.ts done <task>                        close a human task (the sidebar's DONE button) -> { "message" }
//   node src/view.ts project <id | name>                 one project.md, the same shape
//
// Everything read from files is untrusted (agents write into them): control characters
// are stripped before anything leaves this module.
//
// This file only re-exports (plus the command-line entry); the code lives in
//   view-types.ts    shapes shared by the modules
//   view-format.ts   cleaning and formatting, tail reads, plan-usage reading, log readers
//   view-notify.ts   CI heal lines, event parser, notifier
//   view-weekly.ts   weekly trend
//   view-build.ts    the dashboard snapshot (buildView)
//   view-live.ts     live agents and the person's turn
//   view-detail.ts   read-only task/project details, overlay facts and buttons
//   view-actions.ts  pause/stop/start, done, task, project, add-task and set-field actions
//   view-cli.ts      the command line
//
// startDispatcher (view-actions.ts) answers `return 'Dispatcher started';`; test/view.test.ts checks that text here.

import { fileURLToPath } from 'node:url';
import { runCli } from './view-cli.ts';

export { readUsage, saveUsage, clean, agentsLine, age, kf, fit, readTail } from './view-format.ts';
export type { UsageLimit } from './view-format.ts';
export type { AttentionAction, AttentionItem } from './view-types.ts';
export {
  shortId,
  reviewAlert,
  ALERT_TTL_MS,
  movedOn,
  CI_HEAL_EVENTS,
  ciHealLine,
  ciHealAlerts,
  parseEvents,
  createNotifier,
} from './view-notify.ts';
export type { Notification, NotifyRow } from './view-notify.ts';
export { weeklySummary } from './view-weekly.ts';
export type { WeekSummary, DaySummary, WeeklyTrend } from './view-weekly.ts';
export { buildView } from './view-build.ts';
export {
  OVERLAY_ACTIONS,
  PROJECT_ACTIONS,
  actionsOf,
  projectActionsOf,
  factsOf,
  waitsFor,
  taskDetail,
  traceText,
  projectDetail,
} from './view-detail.ts';
export type { TaskFacts } from './view-detail.ts';
export {
  setPaused,
  markDone,
  taskAction,
  projectAction,
  addTaskArgs,
  addTask,
  requestStop,
  startDispatcher,
  SET_FIELDS,
  setField,
} from './view-actions.ts';
export type { AddTaskInput } from './view-actions.ts';

if (process.argv[1] === fileURLToPath(import.meta.url)) await runCli();
