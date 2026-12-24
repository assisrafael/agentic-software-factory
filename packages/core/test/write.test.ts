import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appendLog, configureTaskWriter, createTaskFile, setFields, updateTask } from '../src/index.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-write-'));
const lockFile = path.join(dir, '.dispatcher', 'writer.lock');
configureTaskWriter({ lockFile });
const SRC = fileURLToPath(new URL('../src/index.ts', import.meta.url));
const TASK = `---\nstatus: todo\n# a comment\nupdated: 2026-01-01 00:00\n---\n\n# T\n\n## Log\n\n- first\n`;
const fresh = (name: string): string => {
  const f = path.join(dir, name);
  fs.writeFileSync(f, TASK, { mode: 0o640 });
  fs.chmodSync(f, 0o640);
  return f;
};

test('updateTask keeps mode, comments and field order, leaves no temp file', () => {
  const f = fresh('a.md');
  setFields(f, { status: 'doing', extra: [1, 2] });
  const t = fs.readFileSync(f, 'utf8');
  assert.match(t, /^---\nstatus: doing\n# a comment\nupdated: .*\nextra: \[1, 2\]\n---/);
  assert.equal(fs.statSync(f).mode & 0o777, 0o640);
  assert.deepEqual(
    fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')),
    [],
  );
  assert.equal(fs.existsSync(lockFile), false);
});

test('a failing change writes nothing and releases the lock', () => {
  const f = fresh('b.md');
  assert.throws(() =>
    updateTask(f, () => {
      throw new Error('nope');
    }),
  );
  assert.equal(fs.readFileSync(f, 'utf8'), TASK);
  assert.equal(fs.existsSync(lockFile), false);
});

test('two processes writing concurrently lose nothing', async () => {
  const f = fresh('d.md');
  const code = (kind: string): string => `
    import { setFields, appendLog, configureTaskWriter } from ${JSON.stringify(SRC)};
    configureTaskWriter({ lockFile: ${JSON.stringify(lockFile)} });
    for (let i = 0; i < 40; i++) ${kind === 'set' ? 'setFields(process.argv[1], { ["k" + i]: i })' : 'appendLog(process.argv[1], "line " + i)'};
  `;
  const run = (kind: string): Promise<number | null> =>
    new Promise((res) =>
      spawn(process.execPath, ['--input-type=module', '-e', code(kind), f], { stdio: 'inherit' }).on('close', res),
    );
  const reader = setInterval(() => {
    const t = fs.readFileSync(f, 'utf8');
    assert.match(t, /^---\nstatus: todo\n[\s\S]*\n---\n/);
    assert.ok(t.includes('## Log'));
  }, 1);
  const codes = await Promise.all([run('set'), run('log')]);
  clearInterval(reader);
  assert.deepEqual(codes, [0, 0]);
  const t = fs.readFileSync(f, 'utf8');
  for (let i = 0; i < 40; i++) {
    assert.ok(t.includes(`\nk${i}: ${i}\n`), `k${i}`);
    assert.ok(t.includes(` line ${i}\n`), `line ${i}`);
  }
});

test('a stale lock (dead pid) is taken over', () => {
  const f = fresh('e.md');
  const dead = spawnSync(process.execPath, ['-e', '']).pid as number;
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, JSON.stringify({ pid: dead, started: Date.now(), host: os.hostname() }));
  setFields(f, { status: 'done' });
  assert.match(fs.readFileSync(f, 'utf8'), /status: done/);
  assert.equal(fs.existsSync(lockFile), false);
});

test('a live lock makes a writer wait, then succeed once it is released', async () => {
  const f = fresh('g.md');
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, started: Date.now(), host: os.hostname() }));
  setTimeout(() => fs.rmSync(lockFile), 300);
  const code = `
    import { setFields, configureTaskWriter } from ${JSON.stringify(SRC)};
    configureTaskWriter({ lockFile: ${JSON.stringify(lockFile)} });
    setFields(process.argv[1], { status: 'review' });`;
  const r = await new Promise<number | null>((res) =>
    spawn(process.execPath, ['--input-type=module', '-e', code, f], { stdio: 'inherit' }).on('close', res),
  );
  assert.equal(r, 0);
  assert.match(fs.readFileSync(f, 'utf8'), /status: review/);
});

test('a live lock that stays held times out with a clear error', () => {
  const f = fresh('h.md');
  fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, started: Date.now(), host: os.hostname() }));
  configureTaskWriter({ timeoutMs: 150 });
  try {
    assert.throws(() => setFields(f, { status: 'x' }), /held by pid \d+.*waited/);
    assert.equal(fs.readFileSync(f, 'utf8'), TASK);
  } finally {
    configureTaskWriter({ timeoutMs: 5000 });
    fs.rmSync(lockFile, { force: true });
  }
});

test('a file edited by hand during the change is re-read; a file that keeps changing fails', () => {
  const f = fresh('i.md');
  let n = 0;
  updateTask(f, (text) => {
    if (n++ === 0) fs.writeFileSync(f, `${text}\nhand edit\n`); // a person saves in between
    return text.replace('status: todo', 'status: doing');
  });
  const t = fs.readFileSync(f, 'utf8');
  assert.match(t, /status: doing/);
  assert.match(t, /hand edit/);
  assert.equal(n, 2);
  assert.throws(() => updateTask(f, (text) => (fs.appendFileSync(f, 'x'), text)), /keeps changing/);
});

test('createTaskFile refuses to replace an existing file', () => {
  const f = path.join(dir, 'new', 'project.md');
  createTaskFile(f, 'x');
  assert.throws(() => createTaskFile(f, 'y'), /EEXIST/);
  assert.equal(fs.readFileSync(f, 'utf8'), 'x');
});
