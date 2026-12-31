import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { consolidateJournal } from '../src/journal.ts';
import { runAgentCli } from '../src/agent-cli.ts';

const SHA = 'a'.repeat(40);
const mk = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-'));
  const taskFile = path.join(d, 't.md');
  fs.writeFileSync(taskFile, '---\nstatus: doing\nupdated: x\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n');
  const journal = path.join(d, 'j', 't.jsonl');
  const env = { FACTORY_TASK: 't', FACTORY_ROLE: 'builder', FACTORY_RUN: 'r1', FACTORY_JOURNAL: journal };
  const cli = (argv: string[], e: Record<string, string> = env, stdin = '') =>
    runAgentCli(argv, { env: e, stdin: () => stdin });
  const consolidate = (runs: Record<string, { role: 'builder' | 'reviewer'; sha?: string }>) =>
    consolidateJournal({ taskFile, journal, offsetFile: path.join(d, 'j', 't.offset'), runs });
  return { d, taskFile, journal, env, cli, consolidate };
};

test('every entry type is applied once, in order; a second pass adds nothing', () => {
  const { taskFile, cli, env, consolidate } = mk();
  const rev = { ...env, FACTORY_ROLE: 'reviewer', FACTORY_RUN: 'r2' };
  assert.equal(cli(['builder', 'log', 'one'], env).code, 0);
  assert.equal(cli(['builder', 'assumption', '--text', '-'], env, 'multi\nline').code, 0);
  assert.equal(cli(['builder', 'result', '--summary', 'did it', '--pr', 'https://x/pr/1']).code, 0);
  assert.equal(cli(['builder', 'blocked', '--reason', 'stuck']).code, 0);
  assert.equal(
    cli(['reviewer', 'finding', '--severity', 'nit', '--text', 'tidy', '--file', 'a.ts', '--line', '3'], rev).code,
    0,
  );
  assert.equal(cli(['reviewer', 'verdict', '--verdict', 'approved', '--sha', SHA], rev).code, 0);
  const runs = { r1: { role: 'builder' as const }, r2: { role: 'reviewer' as const, sha: SHA } };
  assert.equal(consolidate(runs).applied, 6);
  const once = fs.readFileSync(taskFile, 'utf8');
  assert.match(once, /review_verdict: approved/);
  assert.match(once, /reviewed_sha: a{40}/);
  assert.match(once, /status: blocked/);
  assert.match(once, /blocked_reason: needs_human/);
  assert.doesNotMatch(once, /^pr:/m); // an old --pr is ignored, never trusted
  assert.match(once, /assumption: multi line/);
  assert.match(once, /## Result\n\ndid it/);
  assert.match(once, /\*\*nit\*\* `a.ts:3` tidy/);
  assert.ok(once.indexOf('start') < once.indexOf(' one\n'));
  assert.equal(consolidate(runs).applied, 0);
  assert.equal(fs.readFileSync(taskFile, 'utf8'), once);
});

test('a verdict for another sha, run or role is dropped and logged', () => {
  const { taskFile, cli, env, consolidate } = mk();
  const rev = { ...env, FACTORY_ROLE: 'reviewer', FACTORY_RUN: 'r2' };
  cli(['reviewer', 'verdict', '--verdict', 'approved', '--sha', 'b'.repeat(40)], rev);
  cli(['reviewer', 'verdict', '--verdict', 'approved', '--sha', SHA], { ...rev, FACTORY_RUN: 'other' });
  cli(['builder', 'result', '--summary', 'x']); // run r1 is not known below
  const r = consolidate({ r2: { role: 'reviewer', sha: SHA } });
  assert.equal(r.applied, 0);
  assert.equal(r.dropped, 3);
  const t = fs.readFileSync(taskFile, 'utf8');
  assert.doesNotMatch(t, /review_verdict/);
  assert.match(t, /journal: dropped 3 entries/);
});

test('oversize and unknown entries are refused by the CLI and dropped when written by hand', () => {
  const { journal, cli, env, consolidate } = mk();
  assert.equal(cli(['builder', 'log', 'x'.repeat(2001)]).code, 2);
  assert.equal(cli(['builder', 'frobnicate', 'x']).code, 2);
  assert.equal(cli(['builder', 'log', '--bogus', '1', 'x']).code, 2);
  fs.mkdirSync(path.dirname(journal), { recursive: true });
  const base = { ts: 't', run: 'r1', role: 'builder' };
  fs.writeFileSync(
    journal,
    [
      { ...base, type: 'log', text: 'x'.repeat(5000) },
      { ...base, type: 'nope' },
      { ...base, type: 'log', text: 'ok', extra: 1 },
      { ...base, type: 'log', text: 'fine' },
    ]
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n',
  );
  const r = consolidate({ r1: { role: 'builder' } });
  assert.deepEqual([r.applied, r.dropped], [1, 3]);
});

test('a role cannot use a verb outside its allow-list; --task is ignored', () => {
  const { journal, cli, env } = mk();
  assert.equal(cli(['reviewer', 'result', '--summary', 'x'], { ...env, FACTORY_ROLE: 'reviewer' }).code, 2);
  assert.equal(cli(['builder', 'verdict', '--verdict', 'approved', '--sha', SHA]).code, 2);
  const r = cli(['builder', 'log', '--task', 'other', 'hello']);
  assert.equal(r.code, 0);
  assert.match(r.out, /--task ignored/);
  assert.equal(JSON.parse(fs.readFileSync(journal, 'utf8')).text, 'hello');
});

test('a journal left by a killed agent (half last line) is consolidated, then continued', () => {
  const { taskFile, journal, cli, consolidate } = mk();
  cli(['builder', 'log', 'before']);
  fs.appendFileSync(journal, '{"type":"log","ts":"t","ru');
  assert.equal(consolidate({ r1: { role: 'builder' } }).applied, 1);
  assert.match(fs.readFileSync(taskFile, 'utf8'), /before/);
  cli(['builder', 'log', 'after']); // starts on a new line
  const r = consolidate({ r1: { role: 'builder' } });
  assert.deepEqual([r.applied, r.dropped], [1, 1]);
});

test('the built-in CLI works with only the FACTORY_* variables set', () => {
  const { journal } = mk();
  const cli = fileURLToPath(new URL('../src/agent.ts', import.meta.url));
  const p = spawnSync(process.execPath, [cli, 'builder', 'log', 'hi'], {
    cwd: os.tmpdir(),
    env: {
      FACTORY_TASK: 't',
      FACTORY_ROLE: 'builder',
      FACTORY_RUN: 'r',
      FACTORY_JOURNAL: journal,
      PATH: process.env.PATH,
    },
    encoding: 'utf8',
  });
  assert.equal(p.status, 0, p.stderr);
  assert.equal(JSON.parse(fs.readFileSync(journal, 'utf8')).text, 'hi');
});

test('the decision verb writes an exact `decision:` Log line that logRecords reads', async () => {
  const { taskFile, cli, env, consolidate } = mk();
  assert.equal(cli(['builder', 'decision', 'use X over Y'], env).code, 0);
  assert.equal(cli(['builder', 'assumption', 'Z holds'], env).code, 0);
  consolidate({ r1: { role: 'builder' } });
  const { logRecords } = await import('@software-factory/core');
  const recs = logRecords(fs.readFileSync(taskFile, 'utf8'));
  assert.deepEqual(
    recs.map((r) => [r.kind, r.text]),
    [
      ['decision', 'use X over Y'],
      ['assumption', 'Z holds'],
    ],
  );
  assert.match(recs[0]?.ts ?? '', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

test('## Result text is redacted when applied', () => {
  const { taskFile, cli, consolidate } = mk();
  assert.equal(cli(['builder', 'result', '--summary', 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789 ok']).code, 0);
  consolidate({ r1: { role: 'builder' as const } });
  const t = fs.readFileSync(taskFile, 'utf8');
  assert.match(t, /## Result\n\ntoken \[redacted\] ok/);
});
