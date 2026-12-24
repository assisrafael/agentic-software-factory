// node packages/meta/dist/quality.mjs [--json] [--window-days N]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ArgError, helpText, parseArgs } from '../report/args.ts';
import type { FlagSpec } from '../report/args.ts';
import { renderJson } from '../report/json.ts';
import { renderMarkdown } from '../report/markdown.ts';
import { buildReport, gatingWorkflows, readQuality } from '../quality/report.ts';

const specs: FlagSpec[] = [
  {
    name: 'window-days',
    description: 'days after a merge in which a later PR touching the same files counts',
    type: 'number',
    default: 14,
  },
];

async function main() {
  const bundleDir = path.dirname(fileURLToPath(import.meta.url));
  let args;
  try {
    args = parseArgs(process.argv.slice(2), specs, { bundleDir });
  } catch (e) {
    if (!(e instanceof ArgError)) throw e;
    console.error(e.message);
    process.exit(2);
  }
  if (args.help) {
    process.stdout.write(
      helpText(
        'quality.mjs',
        'Per merged PR, signs it was not good enough: revert, shared files, fix wording, red CI.',
        specs,
      ),
    );
    return;
  }
  const windowDays = args.flags['window-days'] as number;
  if (windowDays < 0) {
    console.error('--window-days must not be negative');
    process.exit(2);
  }
  const opts = { windowDays, now: new Date(), gatingWorkflows: gatingWorkflows(args.factory) };
  const r = await readQuality(opts);
  if (!r.ok) {
    console.error(`quality: ${r.unavailable}`);
    process.exit(1);
  }
  const report = buildReport(r.flags, opts, r.notes);
  process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
}

await main();
