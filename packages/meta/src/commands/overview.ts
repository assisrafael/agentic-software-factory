// node packages/meta/dist/overview.mjs [--json] [--factory <folder>] [--window-days N]: the four reports at a glance.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ArgError, helpText, parseArgs } from '../report/args.ts';
import type { FlagSpec } from '../report/args.ts';
import { renderJson } from '../report/json.ts';
import { renderMarkdown } from '../report/markdown.ts';
import { buildOverview, defaultAreas } from '../overview/report.ts';

const specs: FlagSpec[] = [
  {
    name: 'window-days',
    description: 'days after a merge in which a later PR touching the same files counts (quality)',
    type: 'number',
    default: 14,
  },
];
const summary = 'Summarizes the delivery, cost, quality and review reports with their main figures.';

try {
  const args = parseArgs(process.argv.slice(2), specs, { bundleDir: path.dirname(fileURLToPath(import.meta.url)) });
  const windowDays = args.flags['window-days'] as number;
  if (args.help) process.stdout.write(helpText('node packages/meta/dist/overview.mjs', summary, specs));
  else if (windowDays < 0) throw new ArgError('--window-days must not be negative');
  else {
    const report = await buildOverview(defaultAreas(args.factory, windowDays));
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  if (!(e instanceof ArgError)) throw e;
  process.stderr.write(`${e.message}\n`);
  process.exit(2);
}
