// The `view` command line: `node src/view.ts json|graph|task|...` (usage at the bottom).

import { formatProblem } from '@software-factory/core';
import { CONTROL, loadConfig } from './lib.ts';
import { currentGraph, readGraphFile } from './graph.ts';
import { saveUsage } from './view-format.ts';
import { refreshDiskFree } from './mem.ts';
import { buildView } from './view-build.ts';
import { OVERLAY_ACTIONS, taskDetail, traceText, projectDetail } from './view-detail.ts';
import {
  setPaused,
  requestStop,
  startDispatcher,
  markDone,
  taskAction,
  addTask,
  projectAction,
  setField,
} from './view-actions.ts';
import type { AddTaskInput } from './view-actions.ts';

export async function runCli(): Promise<void> {
  const cmd = process.argv[2] || 'json';
  const problem = formatProblem(CONTROL);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  const act: Record<string, () => string> = {
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    stop: requestStop,
    start: startDispatcher,
  };
  if (cmd === 'json') {
    await refreshDiskFree();
    console.log(JSON.stringify(buildView()));
  } else if (cmd === 'graph') console.log(readGraphFile()?.trim() ?? JSON.stringify(currentGraph(loadConfig())));
  else if (cmd === 'task') console.log(JSON.stringify(taskDetail(process.argv[3])));
  else if (cmd === 'trace') console.log(JSON.stringify(await traceText(process.argv[3])));
  else if (cmd === 'project') console.log(JSON.stringify(projectDetail(process.argv[3])));
  else if (cmd === 'done') console.log(JSON.stringify({ message: markDone(process.argv[3]) }));
  else if ((OVERLAY_ACTIONS as readonly string[]).includes(cmd))
    console.log(JSON.stringify({ message: await taskAction(cmd, process.argv[3]) }));
  else if (cmd === 'usage') console.log(JSON.stringify({ message: saveUsage(process.argv[3]) }));
  else if (cmd === 'add-task') {
    let input: AddTaskInput = {};
    try {
      input = JSON.parse(process.argv[3] ?? '{}');
    } catch {
      /* refused below */
    }
    console.log(JSON.stringify({ message: addTask(input) }));
  } else if (cmd === 'project-action')
    console.log(
      JSON.stringify({
        message: projectAction(process.argv[3], process.argv[4]),
      }),
    );
  else if (cmd === 'set-field')
    console.log(
      JSON.stringify({
        message: setField(process.argv[3], process.argv[4], process.argv[5], process.argv[6]),
      }),
    );
  else if (act[cmd]) console.log(JSON.stringify({ message: act[cmd]() }));
  else {
    console.error(
      'usage: view [json|graph|pause|resume|start|stop|task <name>|trace <task>|done <task>|retry|review|resolve|cancel|merge|pr|lastrun <task>|project <id or name>|project-action approve|resume|pause|close|cancel <project>|add-task <json>|usage <json>|set-field task|project <name> priority|merge <value>]',
    );
    process.exit(2);
  }
}
