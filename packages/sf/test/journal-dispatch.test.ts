// The dispatcher side of the agent journal: runs built from agent records, the final sweep before a record is
// removed or replaced, and the FACTORY_* binding of a spawned agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-jd-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const { spawnClaude } = await import('../src/agents/run.ts');
const { runAgentCli } = await import('../src/agent-cli.ts');

const SHA = 'a'.repeat(40);
const tasks = path.join(control, 'projects', 'p', 'tasks');
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'p', 'project.md'),
  '---\nstatus: active\nname: P\nid: P\n---\n\n# P\n',
);
let n = 0;
const mkTask = () => {
  const name = `P-000${++n}-t`;
  const file = path.join(tasks, `${name}.md`);
  fs.writeFileSync(file, '---\nstatus: doing\nupdated: x\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n');
  return { name, file };
};
const agent = (name: string, role: string, run: string, argv: string[], stdin = '') =>
  runAgentCli([role, ...argv], {
    env: { FACTORY_TASK: name, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: lib.journalFile(name) },
    stdin: () => stdin,
  });
const record = (kind: string, name: string, rec: Record<string, unknown>) => {
  fs.mkdirSync(path.join(lib.STATE, kind), { recursive: true });
  fs.writeFileSync(lib.recordFile(kind, name), JSON.stringify(rec));
};

test("consolidateJournals applies a dead agent's journal using its record", () => {
  const { name, file } = mkTask();
  record('builders', name, { run: 'r1', pid: 1 });
  assert.equal(agent(name, 'builder', 'r1', ['log', 'hello']).code, 0);
  assert.equal(agent(name, 'builder', 'r1', ['result', '--summary', 'done it']).code, 0);
  lib.consolidateJournals(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /hello/);
  assert.match(t, /## Result\n\ndone it/);
  lib.consolidateJournals(() => {});
  assert.equal(fs.readFileSync(file, 'utf8'), t);
});

test('a record removed after the agent wrote its entries does not lose them', () => {
  const { name, file } = mkTask();
  record('reviewers', name, { run: 'r2', sha: SHA, pid: 1 });
  assert.equal(agent(name, 'reviewer', 'r2', ['verdict', '--verdict', 'approved', '--sha', SHA]).code, 0);
  lib.removeRecord('reviewers', name); // the collector, before any pass sweep ran
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /review_verdict: approved/);
  assert.match(t, new RegExp(`reviewed_sha: ${SHA}`));
  lib.consolidateJournals(() => {});
  assert.equal(fs.readFileSync(file, 'utf8'), t);
});

test('a verdict for another sha is dropped, logged as an event and said', () => {
  const { name, file } = mkTask();
  record('reviewers', name, { run: 'r3', sha: 'b'.repeat(40), pid: 1 });
  agent(name, 'reviewer', 'r3', ['verdict', '--verdict', 'approved', '--sha', SHA]);
  const said: string[] = [];
  lib.consolidateJournals((l) => said.push(l));
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /review_verdict/);
  assert.equal(said.length, 1);
  assert.match(fs.readFileSync(lib.EVENTS, 'utf8'), /journal_dropped/);
});

test('a journal with no task is skipped', () => {
  fs.mkdirSync(lib.JOURNAL, { recursive: true });
  fs.writeFileSync(path.join(lib.JOURNAL, 'NOPE.jsonl'), '{"type":"log"}\n');
  lib.consolidateJournals(() => assert.fail('says nothing'));
});

test("a replaced record keeps the previous run's unread entries", async () => {
  const { name, file } = mkTask();
  const bin = path.join(control, 'fake-claude');
  fs.writeFileSync(bin, '#!/bin/sh\nenv > "$OUTFILE.tmp"\nmv "$OUTFILE.tmp" "$OUTFILE"\n', { mode: 0o755 });
  record('builders', name, { run: 'old', pid: 1 });
  agent(name, 'builder', 'old', ['log', 'from the old run']);
  const cfg = structuredClone(DEFAULTS);
  cfg.workers.claude_command = bin;
  process.env.OUTFILE = path.join(control, 'env.txt');
  spawnClaude({
    kind: 'builders',
    name,
    cwd: control,
    prompt: 'x',
    cfg,
    addDirs: [],
    logName: `${name}.log`,
    env: { OUTFILE: process.env.OUTFILE },
    onError: (e) => assert.fail(String(e)),
  });
  assert.match(fs.readFileSync(file, 'utf8'), /from the old run/);
  const rec = lib.readRecord('builders', name) as { run: string };
  assert.notEqual(rec.run, 'old');
  for (let i = 0; i < 50 && !fs.existsSync(process.env.OUTFILE); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 200));
  const env = fs.readFileSync(process.env.OUTFILE, 'utf8');
  assert.match(env, new RegExp(`FACTORY_TASK=${name}`));
  assert.match(env, /FACTORY_ROLE=builder/);
  assert.match(env, new RegExp(`FACTORY_RUN=${rec.run}`));
  assert.ok(env.includes(`FACTORY_JOURNAL=${lib.journalFile(name)}`));
});
