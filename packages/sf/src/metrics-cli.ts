// CLI entry of the metrics report (built as dist/metrics.mjs): `metrics [task] [--json]`.
// Kept apart from metrics.ts, a library that dispatch.mjs bundles; a main-module guard there would fire for every dispatch subcommand.
import { budgetRows, compute, render, timeline } from './metrics.ts';
import { loadConfig } from './lib.ts';

const arg = process.argv[2];
const data = compute();
if (arg === '--json') console.log(JSON.stringify({ summary: data.summary, tasks: data.rows }, null, 2));
else if (arg) process.stdout.write(timeline(arg, data.events));
else
  process.stdout.write(
    render(data, budgetRows(loadConfig().budget.default_max_tokens, loadConfig().budget.default_max_usd)),
  );
