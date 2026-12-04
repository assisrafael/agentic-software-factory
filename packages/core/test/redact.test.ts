import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendLog, appendLogOnce, appendReviewText, logNames, redact, updateTask } from '../src/index.ts';

const R = '[redacted]';

test('redact: each token shape', () => {
  const cases = [
    'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    'github_pat_11ABCDEFG0123456789_abcdefghij',
    'gho_abcdefghijklmnopqrstuvwxyz0123456789',
    'sk-ant-api03-abcdefghijklmnop',
    'AKIAIOSFODNN7EXAMPLE',
  ];
  for (const c of cases) assert.equal(redact(`x ${c} y`, {}), `x ${R} y`, c);
  assert.equal(
    redact('a\n-----BEGIN RSA PRIVATE KEY-----\nMIIB\nzz\n-----END RSA PRIVATE KEY-----\nb', {}),
    `a\n${R}\nb`,
  );
  assert.equal(redact('Authorization: Bearer abc123def456', {}), `Authorization: Bearer ${R}`);
  assert.equal(redact('Authorization: Basic dXNlcjpwYXNz', {}), `Authorization: Basic ${R}`);
  assert.equal(redact('the basic idea', {}), 'the basic idea');
});

test('redact: URL credentials and token query parameters', () => {
  assert.equal(redact('fatal: https://user:secret@github.com/x.git', {}), `fatal: https://${R}@github.com/x.git`);
  assert.equal(redact('https://h/p?a=1&access_token=abc&b=2', {}), `https://h/p?a=1&access_token=${R}&b=2`);
  for (const k of ['token', 'auth', 'key', 'password'])
    assert.equal(redact(`https://h/?${k}=zzz`, {}), `https://h/?${k}=${R}`);
});

test('redact: values of *_TOKEN/_SECRET/_KEY environment variables', () => {
  const env = { MY_TOKEN: 'hunter2hunter2', OTHER: 'plainvalue1', DB_SECRET: 'abcd1234xyz' };
  assert.equal(redact('got hunter2hunter2 and abcd1234xyz and plainvalue1', env), `got ${R} and ${R} and plainvalue1`);
});

test('appendLog, appendLogOnce and Review entries store tokens redacted', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-redact-')), 't.md');
  fs.writeFileSync(f, '---\nstatus: todo\n---\n\n# T\n');
  appendLog(f, 'push failed: https://u:pw@github.com/x ghp_abcdefghijklmnopqrstuvwxyz0123456789');
  appendLogOnce(f, 'again ghp_abcdefghijklmnopqrstuvwxyz0123456789');
  appendLogOnce(f, 'again ghp_abcdefghijklmnopqrstuvwxyz0123456789');
  updateTask(f, [{ review: 'finding: token=sekrit123' }]);
  const t = fs.readFileSync(f, 'utf8');
  assert.ok(!/ghp_|pw@|sekrit123/.test(t), t);
  assert.equal(t.match(/again/g)?.length, 1, 'repeat still deduplicated');
  assert.ok(!appendReviewText('# x', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789').includes('ghp_'));
});

test('logNames: escapes, truncates and caps', () => {
  assert.equal(logNames(['a\nb', 'c`d']), "a\\nb, c\\'d");
  const long = logNames(['x'.repeat(300)]);
  assert.ok(long.length <= 125 && long.startsWith('x'.repeat(120)));
  const many = logNames(Array.from({ length: 12 }, (_, i) => `f${i}`));
  assert.equal(many, 'f0, f1, f2, f3, f4 +7 more');
  assert.equal(logNames([]), '');
});
