import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-com-'));
process.env.FACTORY_CONTROL = path.join(root, 'factory');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { loadConfig } = await import('@software-factory/core');
const { postIssueComments } = await import('../src/tracker/comments.ts');
const { prText } = await import('../src/agents/publish.ts');

const cfg = loadConfig(process.env.FACTORY_CONTROL);
cfg.tracker.enabled = true;
const stateFile = path.join(root, 'c.json');
const url = 'https://github.com/o/r/issues/7';
const file = path.join(root, 'GH-7.md');
fs.writeFileSync(file, '# T\n\n## Goal\nG\n\n## Result\nDid the thing.\n');
const mk = (fm: any): any => ({ name: 'GH-7', file, fm: { issue: url, ...fm } });
const calls: string[][] = [];
const gh = async (a: string[]) => {
  calls.push(a);
  return '';
};
const go = (t: any) => postIssueComments(cfg, { cwd: root, tasks: [t], say: () => {}, stateFile, gh });

test('one link comment, once, and one result comment on done', async () => {
  await go(mk({ status: 'doing' }));
  assert.equal(calls.length, 0);
  await go(mk({ status: 'review', pr: 'https://github.com/o/r/pull/9' }));
  await go(mk({ status: 'review', pr: 'https://github.com/o/r/pull/9' }));
  assert.equal(calls.length, 1);
  assert.ok(calls[0]!.join(' ').includes('repos/o/r/issues/7/comments'));
  await go(mk({ status: 'done', pr: 'https://github.com/o/r/pull/9' }));
  await go(mk({ status: 'done', pr: 'https://github.com/o/r/pull/9' }));
  assert.equal(calls.length, 2);
  assert.ok(!calls.some((c) => c.includes('close')));
});

test('the PR body has a Fixes line only for imported tasks', () => {
  assert.match(prText(mk({}), '').body, /\nFixes https:\/\/github.com\/o\/r\/issues\/7$/);
  assert.ok(!/Fixes/.test(prText({ ...mk({}), fm: {} }, '').body));
});
