import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';
import type { Task } from '../src/lib.ts';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-run-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const run = await import('../src/agents/run.ts');
const { STATE, EVENTS } = lib;
const {
  classifyRun,
  readLimit,
  retryable,
  retriesLeft,
  backoffMs,
  resetAt,
  holdForLimit,
  limitHold,
  breakerFailure,
  breakerSuccess,
  breakerHold,
  memoryHold,
  readMemAvailableMb,
  activeHold,
  readUsage,
  endRun,
  keepFailedOutput,
  hhmm,
} = run;

const cfg = () => structuredClone(DEFAULTS);
fs.mkdirSync(STATE, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-run-out-'));
let n = 0;
// Writes a fixture `--output-format json` result (or raw text) and returns its path.
const out = (o: unknown, raw = false): string => {
  const f = path.join(dir, `o${n++}.json`);
  fs.writeFileSync(f, raw ? String(o) : JSON.stringify(o));
  return f;
};
const task = (fm: Record<string, unknown>) => ({ fm }) as unknown as Task;

test('classifyRun: usage limit', () => {
  const c = classifyRun(out({ is_error: true, result: "You've hit your 5-hour limit · resets 10:30pm (UTC)" }));
  assert.equal(c.kind, 'limit');
  assert.match(c.message, /5-hour limit/);
  assert.equal(readLimit(out({ is_error: true, result: 'Usage limit reached' })), 'Usage limit reached');
  assert.equal(readLimit(out({ is_error: false, result: 'done' })), null);
});

test('classifyRun: transient API errors', () => {
  for (const msg of [
    'API Error: Overloaded',
    'request timed out',
    'HTTP 503',
    'ECONNRESET socket hang up',
    'Internal server error',
    'please try again',
  ]) {
    assert.equal(classifyRun(out({ is_error: true, result: msg })).kind, 'transient', msg);
  }
  assert.equal(classifyRun(out({ is_error: true, result: '', terminal_reason: 'api_error' })).kind, 'transient');
  assert.equal(classifyRun(out({ is_error: true, result: '', terminal_reason: 'api_error' })).message, 'api_error');
});

test('classifyRun: crash (missing, empty or unreadable output)', () => {
  assert.equal(classifyRun(path.join(dir, 'missing.json')).kind, 'crash');
  assert.deepEqual(classifyRun(out('  \n', true)), { kind: 'crash', message: 'no output' });
  assert.deepEqual(classifyRun(out('{"trunc', true)), { kind: 'crash', message: 'no readable output' });
});

test('classifyRun: real error is not retryable; ok; array output; control chars and length', () => {
  const e = classifyRun(out({ is_error: true, subtype: 'error_max_turns', result: 'Reached max turns' }));
  assert.equal(e.kind, 'error');
  assert.equal(retryable(e), false);
  assert.equal(classifyRun(out({ is_error: false, result: 'all done' })).kind, 'ok');
  assert.equal(classifyRun(out([{ type: 'system' }, { is_error: true, result: 'overloaded' }])).kind, 'transient');
  const long = classifyRun(out({ is_error: true, result: 'a\nb\x00' + 'x'.repeat(300) }));
  assert.equal(long.message.length, 200);
  assert.ok(!/[\x00-\x1f]/.test(long.message));
});

test('retryable: transient and crash only', () => {
  for (const [kind, want] of [
    ['transient', true],
    ['crash', true],
    ['limit', false],
    ['error', false],
    ['ok', false],
  ] as const) {
    assert.equal(retryable({ kind, message: '' }), want, kind);
  }
});

test('retriesLeft respects max_retries, the field and recovery.enabled', () => {
  const c = cfg();
  assert.equal(retriesLeft(c, task({})), true);
  assert.equal(retriesLeft(c, task({ retries: 2 })), true);
  assert.equal(retriesLeft(c, task({ retries: 3 })), false);
  assert.equal(retriesLeft(c, task({ retries: 3, review_retries: 0 }), 'review_retries'), true);
  assert.equal(retriesLeft(c, task({ review_retries: 3 }), 'review_retries'), false);
  c.recovery.enabled = false;
  assert.equal(retriesLeft(c, task({})), false);
});

test('backoffMs: n x backoff_minutes, at least 1x', () => {
  const c = cfg();
  assert.equal(backoffMs(c, 1), 10 * 60e3);
  assert.equal(backoffMs(c, 3), 30 * 60e3);
  assert.equal(backoffMs(c, 0), 10 * 60e3);
  c.recovery.backoff_minutes = 2;
  assert.equal(backoffMs(c, 2), 4 * 60e3);
});

test('resetAt parses "resets <time> (UTC)", rolls to tomorrow, else half an hour', () => {
  const now = Date.UTC(2026, 11, 2, 12, 0, 0);
  assert.equal(resetAt('resets 10:30pm (UTC)', now), Date.UTC(2026, 11, 2, 22, 30) + 60e3);
  assert.equal(resetAt('resets 10am (UTC)', now), Date.UTC(2026, 11, 3, 10, 0) + 60e3);
  assert.equal(resetAt('resets 12am (UTC)', now), Date.UTC(2026, 11, 3, 0, 0) + 60e3);
  assert.equal(resetAt('resets 18:15 (UTC)', now), Date.UTC(2026, 11, 2, 18, 15) + 60e3);
  assert.equal(resetAt('no time here', now), now + 30 * 60e3);
  assert.equal(hhmm(Date.UTC(2026, 11, 2, 22, 31)), '22:31 UTC');
});

test('usage-limit hold: written, active, then expired (ignored, left in place)', () => {
  const limitFile = path.join(STATE, 'limit');
  fs.rmSync(limitFile, { force: true });
  assert.equal(limitHold(), null);
  const until = holdForLimit('hit your 5-hour limit');
  assert.ok(until > Date.now());
  const h = limitHold();
  assert.equal(h?.until, until);
  assert.equal(h?.message, 'hit your 5-hour limit');
  assert.equal(activeHold(cfg())?.why, 'usage limit');
  fs.writeFileSync(limitFile, JSON.stringify({ until: Date.now() - 1, message: 'old' }));
  assert.equal(limitHold(), null);
  assert.equal(fs.existsSync(limitFile), true, 'a read never deletes');
});

test('circuit breaker: opens after N failures, half-opens, resets on success; limit does not count', () => {
  const file = path.join(STATE, 'breaker.json');
  fs.rmSync(file, { force: true });
  fs.rmSync(path.join(STATE, 'limit'), { force: true });
  const c = cfg();
  breakerFailure(c, 'a');
  breakerFailure(c, 'b');
  assert.equal(breakerHold(c), null);
  breakerFailure(c, 'c');
  const h = breakerHold(c);
  assert.ok(h && h.until! > Date.now());
  assert.equal(activeHold(c)?.why, 'circuit breaker open after repeated failures');
  // expiry half-opens: one more failure reopens at once
  fs.writeFileSync(file, JSON.stringify({ failures: 3, until: Date.now() - 1, message: 'c' }));
  assert.equal(breakerHold(c), null);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).failures, 3, 'a read never rewrites');
  breakerFailure(c, 'd');
  assert.ok(breakerHold(c));
  // a good run resets it
  breakerSuccess();
  assert.equal(breakerHold(c), null);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { failures: 0 });
  // disabled recovery records nothing
  c.recovery.enabled = false;
  breakerFailure(c, 'x');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { failures: 0 });
  // message is truncated
  c.recovery.enabled = true;
  breakerFailure(c, 'y'.repeat(500));
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).message.length, 160);
  fs.rmSync(file, { force: true });
});

test('nothing holds by default', () => {
  fs.rmSync(path.join(STATE, 'breaker.json'), { force: true });
  fs.rmSync(path.join(STATE, 'limit'), { force: true });
  assert.equal(activeHold(cfg()), null);
});

test('readUsage extracts tokens, turns and models; null when unreadable', () => {
  const u = readUsage(
    out({
      num_turns: 4,
      duration_api_ms: 10,
      is_error: false,
      subtype: 'success',
      modelUsage: { 'claude-x': {} },
      usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 },
    }),
  );
  assert.deepEqual(u, {
    turns: 4,
    api_ms: 10,
    result: null,
    permission_denials: [],
    cost_usd: null,
    is_error: false,
    subtype: 'success',
    models: ['claude-x'],
    in: 1,
    out: 2,
    cache_read: 3,
    cache_create: 4,
  });
  assert.equal(readUsage(path.join(dir, 'nope.json')), null);
});

test('endRun: a failed run keeps its output and records the event; a good run resets the breaker', () => {
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  const bad = out({ is_error: true, result: 'tool failure' });
  fs.writeFileSync(lib.recordFile('builders', 'T-1'), '{}');
  endRun('builders', 'T-1', { pid: 1, started: Date.now() - 1000, out: bad });
  assert.ok(fs.readdirSync(dir).some((f) => f.endsWith('.failed.json')));
  assert.equal(lib.readRecord('builders', 'T-1'), null);
  const last = fs
    .readFileSync(EVENTS, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
    .pop();
  assert.equal(last.type, 'builder_finished');
  assert.equal(last.task, 'T-1');

  fs.writeFileSync(path.join(STATE, 'breaker.json'), JSON.stringify({ failures: 2 }));
  endRun('builders', 'T-2', { pid: 1, started: Date.now(), out: out({ is_error: false, result: 'ok' }) });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(STATE, 'breaker.json'), 'utf8')), { failures: 0 });
  assert.equal(keepFailedOutput(out('', true)), null);
  assert.equal(keepFailedOutput(path.join(dir, 'gone.json')), null);
});

test('memoryHold: below the threshold holds, above starts, unreadable starts, 0 is off', () => {
  const c = cfg();
  c.dispatcher.min_free_mb = 500;
  assert.match(memoryHold(c, () => 100) ?? '', /low memory: below dispatcher\.min_free_mb/);
  assert.equal(
    memoryHold(c, () => 900),
    null,
  );
  assert.equal(
    memoryHold(c, () => null),
    null,
  );
  c.dispatcher.min_free_mb = 0;
  assert.equal(
    memoryHold(c, () => 1),
    null,
  );
});

test('readMemAvailableMb parses MemAvailable and tolerates a missing file', () => {
  const f = path.join(os.tmpdir(), `meminfo-${process.pid}`);
  fs.writeFileSync(f, 'MemTotal: 8000000 kB\nMemAvailable:    2097152 kB\n');
  assert.equal(readMemAvailableMb(f), 2048);
  fs.rmSync(f);
  assert.equal(readMemAvailableMb(f), null);
});

test('spawnClaude: the transcript is JSONL, .out.json is its last result line, classification unchanged', async () => {
  const fake = path.join(dir, 'fake-claude.mjs');
  fs.writeFileSync(
    fake,
    `#!/usr/bin/env node
const msg = process.env.FAKE_RESULT;
console.log(JSON.stringify({ type: 'system', subtype: 'init' }));
console.log(JSON.stringify({ type: 'assistant', message: { content: 'key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' } }));
if (msg) console.log(JSON.stringify({ type: 'result', is_error: msg !== 'fine', result: msg, num_turns: 2, usage: { input_tokens: 5, output_tokens: 7 } }));
`,
    { mode: 0o755 },
  );
  const logs = path.join(STATE, 'logs');
  for (const [res, kind] of [
    ['fine', 'ok'],
    ["You've hit your 5-hour limit", 'limit'],
    ['boom', 'error'],
    ['', 'crash'],
  ] as const) {
    process.env.FAKE_RESULT = res;
    const c = cfg();
    c.workers.claude_command = fake;
    const name = `T-${kind}`;
    const logPath = run.spawnClaude({
      kind: 'scouts',
      name,
      cwd: dir,
      prompt: 'hi',
      cfg: c,
      addDirs: [],
      logName: `${name}.scout.log`,
      env: { FAKE_RESULT: res },
      onError: (e: Error) => assert.fail(String(e)),
    });
    const rec = JSON.parse(fs.readFileSync(path.join(STATE, 'scouts', `${name}.json`), 'utf8'));
    for (let i = 0; i < 100 && !fs.readFileSync(rec.transcript, 'utf8').includes('system'); i++)
      await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 200));
    assert.match(path.basename(rec.transcript), /^T-.+\.scout\.[0-9a-f-]{36}\.jsonl$/);
    assert.equal(classifyRun(rec.out).kind, kind, kind);
    run.ensureOut(rec.out, true);
    const lines = fs.readFileSync(rec.transcript, 'utf8').trim().split('\n');
    assert.ok(
      lines.every((l) => JSON.parse(l)),
      'every transcript line is JSON',
    );
    assert.ok(!lines.join('').includes('sk-ant-api03-abc'), 'redacted');
    if (res) {
      assert.equal(JSON.parse(fs.readFileSync(rec.out, 'utf8')).result, res);
      assert.equal(readUsage(rec.out)?.out, 7);
    } else assert.equal(fs.readFileSync(rec.out, 'utf8'), '');
    assert.ok(logPath.endsWith('.scout.log') && fs.existsSync(logs));
    fs.rmSync(path.join(STATE, 'scouts', `${name}.json`));
  }
  delete process.env.FAKE_RESULT;
});

test('every agent starts with only user setting sources and no project MCP servers', () => {
  for (const kind of ['builders', 'reviewers', 'resolvers', 'scouts', 'auditors', 'planners']) {
    const args = run.claudeArgs({ kind, cfg: cfg(), model: null, effort: null, addDirs: [] });
    const i = args.indexOf('--setting-sources');
    assert.ok(i >= 0, kind);
    assert.equal(args[i + 1], 'user', kind);
    assert.ok(args.includes('--strict-mcp-config'), kind);
    const j = args.indexOf('--settings');
    assert.ok(j >= 0, kind);
    assert.equal(JSON.parse(args[j + 1] as string).enabledPlugins['sf@software-factory'], false, kind);
  }
});
