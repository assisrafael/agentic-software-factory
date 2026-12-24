import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sessions-'));
fs.mkdirSync(path.join(root, '.git'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { SessionManager, SessionLimitError } = await import('../src/sessions.ts');

// Fake claude: prints an init event, then echoes every stdin line as a stream-json assistant event until stdin closes.
const fake = path.join(root, 'fake-claude.mjs');
fs.writeFileSync(
  fake,
  `#!/usr/bin/env node
import readline from 'node:readline';
console.log(JSON.stringify({ type: 'system', subtype: 'init', cwd: process.cwd(), args: process.argv.slice(2) }));
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => console.log(JSON.stringify({ type: 'assistant', echo: JSON.parse(l).message.content })));
rl.on('close', () => { console.log(JSON.stringify({ type: 'result' })); process.exit(0); });
process.on('SIGTERM', () => {});
`,
  { mode: 0o755 },
);
const mk = (o = {}) =>
  new SessionManager({ command: fake, cwd: root, transcriptDir: path.join(root, 'tr'), killGraceMs: 200, ...o });
const until = async (f: () => boolean) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(f(), 'condition not reached');
};

test('events are recorded in order, a follow-up reaches the program, stop ends it', async () => {
  const m = mk();
  const s = m.start('hello');
  await until(() => s.events.some((e) => (e.event as { echo?: string }).echo === 'hello'));
  m.send(s.id, 'second');
  await until(() => s.events.some((e) => (e.event as { echo?: string }).echo === 'second'));
  const seqs = s.events.map((e) => e.seq);
  assert.deepEqual(
    seqs,
    [...seqs].sort((a, b) => a - b),
  );
  const outs = s.events.filter((e) => e.dir === 'out').map((e) => (e.event as { type: string }).type);
  assert.deepEqual(outs.slice(0, 3), ['system', 'assistant', 'assistant']);
  await m.stop(s.id);
  assert.equal(s.state, 'stopped');
  assert.throws(() => m.send(s.id, 'late'), /not running/);
});

test('the concurrency limit refuses clearly', async () => {
  const m = mk({ maxSessions: 1 });
  const a = m.start('a');
  assert.throws(
    () => m.start('b'),
    (e: Error) => e instanceof SessionLimitError && /Too many sessions: 1/.test(e.message),
  );
  await m.stop(a.id);
  const b = m.start('c'); // a slot is free again
  await m.stopAll();
  assert.equal(b.state, 'stopped');
});

test('a session that exits leaves its full transcript readable', async () => {
  const quick = path.join(root, 'quick.mjs');
  fs.writeFileSync(quick, `#!/usr/bin/env node\nconsole.log('{"type":"result","n":1}');\nconsole.log('plain');\n`, {
    mode: 0o755,
  });
  const m = mk({ command: quick });
  const s = m.start('go');
  await s.done;
  assert.equal(s.state, 'exited');
  const t = m.transcript(s.id);
  assert.deepEqual(
    t.map((e) => e.dir),
    ['in', 'out', 'out'],
  );
  assert.equal((t[1]!.event as { n: number }).n, 1);
  assert.equal(t[2]!.event, 'plain');
});

test('the time limit ends a session', async () => {
  const m = mk({ timeoutSeconds: 0.2 });
  const s = m.start('x');
  await s.done;
  assert.equal(s.state, 'timeout');
});

test('sessions run in the given folder', async () => {
  const m = mk();
  const s = m.start('x');
  await until(() => s.events.some((e) => (e.event as { cwd?: string }).cwd !== undefined));
  assert.equal(
    fs.realpathSync((s.events.find((e) => (e.event as { cwd?: string }).cwd)!.event as { cwd: string }).cwd),
    fs.realpathSync(root),
  );
  await m.stopAll();
});
