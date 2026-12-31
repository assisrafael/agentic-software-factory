import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-passerr-'));
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  paused: false\n');
const { guardedPass, readPassError, passErrorLine, ERROR_FILE } = await import('../src/passerror.ts');
const { buildView } = await import('../src/view.ts');
const { DEFAULTS } = await import('@software-factory/core');

test('default max_pass_failures is 10', () => assert.equal(DEFAULTS.dispatcher.max_pass_failures, 10));

test('failing passes write error.json, show under NEEDS YOU, stop at the limit; a good pass clears it', async () => {
  const logs: string[] = [];
  const boom = () => {
    throw new Error('boom');
  };
  let failures = 0;
  for (let i = 1; i <= 2; i++) {
    const o = await guardedPass(
      boom,
      failures,
      3,
      (s) => logs.push(s),
      () => 'T',
    );
    failures = o.failures;
    assert.equal(o.stop, false);
    assert.deepEqual(readPassError(), { at: 'T', count: i, message: 'boom' });
  }
  const v = buildView(structuredClone(DEFAULTS) as never) as { attention: string[] };
  assert.match(v.attention[0]!, /failed 2 times in a row.*boom/);
  const good = await guardedPass(
    () => ['ok'],
    failures,
    3,
    (s) => logs.push(s),
  );
  assert.deepEqual(good, { lines: ['ok'], failures: 0, stop: false });
  assert.equal(fs.existsSync(ERROR_FILE), false);
  failures = 0;
  let o = await guardedPass(boom, failures, 3, (s) => logs.push(s));
  o = await guardedPass(boom, o.failures, 3, (s) => logs.push(s));
  assert.equal(o.stop, false);
  o = await guardedPass(boom, o.failures, 3, (s) => logs.push(s));
  assert.equal(o.stop, true);
  assert.match(logs.at(-1)!, /stopping: 3 consecutive failed passes/);
  assert.match(passErrorLine(readPassError()!), /3 times/);
});
