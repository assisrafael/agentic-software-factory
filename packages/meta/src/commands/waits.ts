// Where the dispatcher makes work wait: node packages/meta/dist/waits.mjs [--json] [--factory <dir>]
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readEvents } from '../data/factory/events.ts';
import { buildWaitsReport } from '../waits/compute.ts';
import { ArgError, helpText, parseArgs } from '../report/args.ts';
import { renderJson } from '../report/json.ts';
import { renderMarkdown } from '../report/markdown.ts';

const summary =
  'Reports where the dispatcher makes work wait: pass length, waits behind other tasks, slowest commands, heartbeat gap, agent hand-off.';
const bundleDir = path.dirname(fileURLToPath(import.meta.url));

try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir });
  if (args.help) {
    process.stdout.write(helpText('node packages/meta/dist/waits.mjs', summary, []));
  } else {
    const ev = readEvents(args.factory);
    const report = buildWaitsReport({ events: ev.events, eventsReason: ev.reason });
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  console.error(e instanceof ArgError ? `${e.message}\n` : `waits: ${(e as Error).message}\n`);
  process.exitCode = 1;
}
