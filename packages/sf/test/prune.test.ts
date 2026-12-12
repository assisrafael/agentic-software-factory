import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-prune-'));
process.env.FACTORY_CONTROL = control;
const state = path.join(control, '.dispatcher');
const logs = path.join(state, 'logs');
fs.mkdirSync(logs, { recursive: true });
const tdir = path.join(control, 'projects', 'p', 'tasks');
fs.mkdirSync(tdir, { recursive: true });
fs.writeFileSync(path.join(control, 'projects', 'p', 'project.md'), '---\nid: P\nstatus: active\n---\n\n# p\n');
for (const [n, st] of [
  ['P-0001-done', 'done'],
  ['P-0002-doing', 'doing'],
])
  fs.writeFileSync(path.join(tdir, `${n}.md`), `---\nstatus: ${st}\n---\n\n# ${n}\n`);

const { loadConfig } = await import('../src/lib.ts');
const { prune, pruneIfDue, readEventLines, linesSince } = await import('../src/prune.ts');
const { compute } = await import('../src/metrics.ts');
const { parseEvents } = await import('../src/view-notify.ts');

const old = (f: string) => {
  const t = new Date(Date.now() - 60 * 86400e3);
  fs.writeFileSync(path.join(logs, f), 'x');
  fs.utimesSync(path.join(logs, f), t, t);
};

test('old logs of done tasks go, live and recent ones stay', () => {
  old('P-0001-done.log');
  old('P-0001-done.out.json');
  old('P-0002-doing.log');
  fs.writeFileSync(path.join(logs, 'P-0001-done.review.log'), 'recent');
  const cfg = loadConfig();
  assert.equal(prune(cfg, { dryRun: true }).length, 2);
  assert.ok(fs.existsSync(path.join(logs, 'P-0001-done.log')), 'dry run removes nothing');
  prune(cfg);
  assert.deepEqual(fs.readdirSync(logs).sort(), ['P-0001-done.review.log', 'P-0002-doing.log']);
});

test('events.jsonl rotates and metrics still totals the archive', () => {
  const ev = (type: string, task: string, data = {}) => JSON.stringify({ t: 1, at: 'a', type, task, ...data });
  const first = [ev('eligible', 'P-0001-done'), ev('builder_started', 'P-0001-done')].join('\n') + '\n';
  fs.writeFileSync(path.join(state, 'events.jsonl'), first);
  const cfg = loadConfig();
  cfg.retention.events_max_mb = 0.0001; // ~100 bytes
  const out = prune(cfg);
  assert.match(out.join('\n'), /archived events\.jsonl/);
  assert.equal(fs.existsSync(path.join(state, 'events.jsonl')), false);
  const gz = fs.readdirSync(state).filter((f) => /^events-.*\.jsonl\.gz$/.test(f));
  assert.equal(gz.length, 1);
  assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(state, gz[0]!))).toString(), first);
  fs.writeFileSync(path.join(state, 'events.jsonl'), ev('eligible', 'P-0002-doing') + '\n');
  assert.equal(readEventLines().lines.length, 3);
  assert.equal(compute().rows.length, 2, 'rows from the archive and the live file');
  fs.writeFileSync(path.join(state, 'events-2000-01-01.jsonl.gz'), 'not gzip');
  assert.deepEqual(readEventLines().skipped, ['events-2000-01-01.jsonl.gz']);
  fs.rmSync(path.join(state, 'events-2000-01-01.jsonl.gz'));
});

test('pruneIfDue runs once a day', () => {
  const cfg = loadConfig();
  cfg.retention.tmp_sweep = false; // the fake clock below would make every real /tmp entry look old
  const now = Date.now();
  pruneIfDue(cfg, now);
  old('P-0001-done.log');
  assert.deepEqual(pruneIfDue(cfg, now + 3600e3), []);
  assert.equal(fs.existsSync(path.join(logs, 'P-0001-done.log')), true);
  assert.equal(pruneIfDue(cfg, now + 25 * 3600e3).length, 1);
});

test('transcripts: old ones of finished tasks go, live ones stay, the size cap removes the oldest', () => {
  const old2 = (f: string, days: number, size = 1) => {
    const t = new Date(Date.now() - days * 86400e3);
    fs.writeFileSync(path.join(logs, f), 'x'.repeat(size));
    fs.utimesSync(path.join(logs, f), t, t);
  };
  const id = (n: number) => `0000000${n}-0000-0000-0000-000000000000`;
  old2(`P-0001-done.${id(1)}.jsonl`, 60);
  old2(`P-0002-doing.${id(2)}.jsonl`, 60);
  const cfg = loadConfig();
  prune(cfg);
  assert.ok(!fs.existsSync(path.join(logs, `P-0001-done.${id(1)}.jsonl`)));
  assert.ok(fs.existsSync(path.join(logs, `P-0002-doing.${id(2)}.jsonl`)));
  old2(`P-0001-done.${id(3)}.jsonl`, 2, 1048576);
  old2(`P-0001-done.${id(4)}.jsonl`, 1, 1048576);
  (cfg.retention as { logs_max_mb?: number }).logs_max_mb = 1.5;
  prune(cfg);
  assert.ok(!fs.existsSync(path.join(logs, `P-0001-done.${id(3)}.jsonl`)), 'oldest goes');
  assert.ok(fs.existsSync(path.join(logs, `P-0001-done.${id(4)}.jsonl`)));
});

test('a big valid archive is read without a skip, a corrupt one warns once per run', () => {
  const big = path.join(state, 'events-2001-01-01.jsonl.gz');
  const line = JSON.stringify({ t: 1, at: 'a', type: 'eligible', task: 'P-0001-done' });
  fs.writeFileSync(big, zlib.gzipSync(Array(600000).fill(line).join('\n') + '\n'));
  const r = readEventLines();
  assert.deepEqual(r.skipped, []);
  assert.ok(r.lines.length >= 600000, 'every line of the archive is read (no spread over the call stack)');
  fs.rmSync(big);
  const bad = path.join(state, 'events-2002-02-02.jsonl.gz');
  fs.writeFileSync(bad, 'not gzip');
  const seen: string[] = [];
  const orig = console.error;
  console.error = (...a: unknown[]) => void seen.push(a.join(' '));
  try {
    compute();
    compute();
    compute();
  } finally {
    console.error = orig;
    fs.rmSync(bad);
  }
  assert.equal(seen.filter((m) => m.includes('events-2002-02-02')).length, 1);
});

test('linesSince keeps the events inside the window, drops older ones, skips torn lines', () => {
  const line = (t: number) => JSON.stringify({ t, type: 'x', task: 'a' });
  const lines = [line(100), line(299), '{"t":350,"ty', line(300), line(400), 'garbage'];
  // a torn line with a readable time stays (parseEvents skips it as before); one without a time is dropped
  assert.deepEqual(linesSince(lines, 300), ['{"t":350,"ty', line(300), line(400)]);
  assert.equal(linesSince(lines, 0).length, 5);
  assert.deepEqual(parseEvents(linesSince(lines, 300)), [
    { t: 300, type: 'x', task: 'a' },
    { t: 400, type: 'x', task: 'a' },
  ]);
  assert.deepEqual(linesSince([], 300), []);
});

test('readEventLines with skip leaves out the listed event types and keeps a torn tail', () => {
  const ev = path.join(state, 'events.jsonl');
  for (const f of fs.readdirSync(state)) if (/^events/.test(f)) fs.rmSync(path.join(state, f));
  fs.writeFileSync(ev, '{"t":1,"type":"cmd"}\n{"t":2,"type":"done"}\n{"t":3,"type":"pass"}\n{"t":4,"ty');
  assert.deepEqual(readEventLines(['"type":"cmd"', '"type":"pass"']).lines, ['{"t":2,"type":"done"}', '{"t":4,"ty']);
  assert.equal(readEventLines().lines.length, 4);
});
