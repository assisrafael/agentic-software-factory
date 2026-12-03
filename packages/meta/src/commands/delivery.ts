// node packages/meta/dist/delivery.mjs [--json] [--factory <folder>]: how reliably the factory delivers tasks.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeDelivery } from '../delivery/compute.ts';
import { readDeliveryInput } from '../delivery/load.ts';
import { buildReport } from '../delivery/report.ts';
import { ArgError, helpText, parseArgs } from '../report/args.ts';
import { renderJson } from '../report/json.ts';
import { renderMarkdown } from '../report/markdown.ts';

const summary = 'Reports how reliably the factory delivers tasks: outcomes, rework, CI failures, lead and queue time.';
try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir: path.dirname(fileURLToPath(import.meta.url)) });
  if (args.help) process.stdout.write(helpText('node delivery.mjs', summary, []));
  else {
    const report = buildReport(computeDelivery(readDeliveryInput(args.factory)));
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  if (!(e instanceof ArgError)) throw e;
  process.stderr.write(`${e.message}\n`);
  process.exit(2);
}
