// Cost and efficiency report: node packages/meta/dist/cost.mjs [--json] [--factory <dir>]
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readEvents } from '../data/factory/events.ts';
import { readTasks } from '../data/factory/tasks.ts';
import { buildCostReport } from '../cost/compute.ts';
import { ArgError, helpText, parseArgs } from '../report/args.ts';
import { renderJson } from '../report/json.ts';
import { renderMarkdown } from '../report/markdown.ts';

const summary = 'Reports what the factory spends to deliver: tokens and wall time per task, line, PR, model and waste.';
const bundleDir = path.dirname(fileURLToPath(import.meta.url));

try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir });
  if (args.help) {
    process.stdout.write(helpText('node packages/meta/dist/cost.mjs', summary, []));
  } else {
    const ev = readEvents(args.factory);
    const tasks = readTasks(args.factory).map((t) => ({ name: t.name, status: t.status, project: t.project }));
    const report = buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  console.error(e instanceof ArgError ? `${e.message}\n` : `cost: ${(e as Error).message}\n`);
  process.exitCode = 1;
}
