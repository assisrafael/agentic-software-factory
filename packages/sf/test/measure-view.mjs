// Peak memory and file reads of one `view.mjs json` run (the T00029 measurement).
// Usage: FACTORY_CONTROL=<factory> node packages/sf/test/measure-view.mjs <dist/view.mjs> [out.json]
// Prints maxRSS (MB), the reads of events.jsonl and the most-read task file; the JSON goes to out.json when given.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [view, out] = process.argv.slice(2);
if (!view) throw new Error('usage: measure-view.mjs <dist/view.mjs> [out.json]');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-'));
const preload = path.join(dir, 'preload.cjs');
const report = path.join(dir, 'report.json');
fs.writeFileSync(
  preload,
  `const fs = require('node:fs');
const counts = {};
const count = (f) => { if (typeof f === 'string') counts[f] = (counts[f] || 0) + 1; };
for (const k of ['readFileSync']) {
  const o = fs[k];
  fs[k] = function (f, ...a) { count(f); return o.call(this, f, ...a); };
}
process.on('exit', () =>
  fs.writeFileSync(${JSON.stringify(report)}, JSON.stringify({ maxRssMb: Math.round(process.resourceUsage().maxRSS / 1024), counts })));
`,
);
const r = spawnSync(process.execPath, ['--require', preload, view, 'json'], {
  env: process.env,
  encoding: 'utf8',
  maxBuffer: 1 << 28,
});
if (out) fs.writeFileSync(out, r.stdout);
const { maxRssMb, counts } = JSON.parse(fs.readFileSync(report, 'utf8'));
const tasks = Object.entries(counts).filter(([f]) => f.includes(`${path.sep}tasks${path.sep}`) && f.endsWith('.md'));
const events = Object.entries(counts).filter(([f]) => /events.*\.jsonl(\.gz)?$/.test(f));
console.log(`maxRSS ${maxRssMb} MB, output ${r.stdout.length} bytes, exit ${r.status}`);
console.log('events files read:', JSON.stringify(Object.fromEntries(events.map(([f, n]) => [path.basename(f), n]))));
console.log(`task files: ${tasks.length}, max reads of one: ${Math.max(0, ...tasks.map(([, n]) => n))}`);
fs.rmSync(dir, { recursive: true });
