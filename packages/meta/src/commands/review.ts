// node packages/meta/dist/review.mjs [--json] [--factory <folder>]: how well the reviewer works.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ArgError, helpText, parseArgs } from '../report/args.ts';
import { renderJson } from '../report/json.ts';
import { renderMarkdown } from '../report/markdown.ts';
import { readReview } from '../review/report.ts';

const summary =
  'Reports how well the reviewer works: verdicts and rounds, first-round approvals, problems after approval.';
try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir: path.dirname(fileURLToPath(import.meta.url)) });
  if (args.help) process.stdout.write(helpText('node review.mjs', summary, []));
  else {
    const { report } = await readReview(args.factory);
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  if (!(e instanceof ArgError)) throw e;
  process.stderr.write(`${e.message}\n`);
  process.exit(2);
}
