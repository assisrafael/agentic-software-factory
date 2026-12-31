import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lint } from '../src/lint.ts';
import { IDEA_TEMPLATE } from '../src/ideas.ts';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lint-ideas-'));
fs.mkdirSync(path.join(control, 'projects', 'good'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'good', 'project.md'),
  '---\nid: GOOD\nstatus: active\n---\n\n# good\n',
);

const before = lint({ control });
const idea = (name: string, text: string) => {
  fs.mkdirSync(path.join(control, 'ideas'), { recursive: true });
  fs.writeFileSync(path.join(control, 'ideas', name), text);
};
const valid = IDEA_TEMPLATE.replace('{{title}}', 't').replace('## Summary\n', '## Summary\nSomething.\n');

test('no ideas folder: unchanged', () => assert.deepEqual(before, []));

test('valid idea has no finding', () => {
  idea('I00001-ok.md', valid);
  assert.deepEqual(lint({ control }), []);
});

test('errors and warnings', () => {
  idea('I00002-bad.md', '---\nstatus: weird\npromoted_to: [NOPE]\n---\n\n# t\n\n## Summary\n\n## History\nx\n');
  idea(
    'I00003-promoted.md',
    valid.replace('status: open', 'status: promoted').replace('## Open questions\n', '## Open questions\nWhy?\n'),
  );
  const f = lint({ control });
  const has = (level: string, where: string, re: RegExp) =>
    assert.ok(
      f.some((x) => x.level === level && x.where === where && re.test(x.message)),
      JSON.stringify(f, null, 1),
    );
  has('error', 'I00002-bad.md', /status "weird"/);
  has('error', 'I00002-bad.md', /missing section "Analysis"/);
  has('error', 'I00002-bad.md', /History/);
  has('error', 'I00002-bad.md', /promoted_to "NOPE" names no project/);
  has('warning', 'I00002-bad.md', /Summary is empty/);
  has('warning', 'I00003-promoted.md', /open questions/);
  assert.ok(!f.some((x) => x.where === 'I00001-ok.md'));
});

test('an old idea warns', () => {
  const old = path.join(control, 'ideas', 'I00001-ok.md');
  const t = new Date(Date.now() - 90 * 86_400_000);
  fs.utimesSync(old, t, t);
  assert.ok(lint({ control }).some((x) => x.where === 'I00001-ok.md' && /not updated for 9\d days/.test(x.message)));
});
