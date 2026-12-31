// The Overview's gardener line: an open gardener pull request is listed, nothing else is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openGardenerPrs } from '../src/view-gardener.ts';

const rec = (name: string, source: string, status: string, pr?: string) =>
  ({ name, source, fm: { status, ...(pr ? { pr } : {}) } }) as any;

test('an open gardener pull request is listed with its link', () => {
  const got = openGardenerPrs([rec('G00001-x', 'gardener', 'review', 'https://github.com/o/r/pull/7')]);
  assert.deepEqual(got, [{ task: 'G00001-x', pr: 'https://github.com/o/r/pull/7' }]);
});

test('with none open nothing is listed', () => {
  assert.deepEqual(openGardenerPrs([]), []);
  assert.deepEqual(
    openGardenerPrs([
      rec('G00001-x', 'gardener', 'cancelled', 'https://github.com/o/r/pull/7'),
      rec('G00002-y', 'gardener', 'done', 'https://github.com/o/r/pull/8'),
      rec('G00003-z', 'gardener', 'review'),
      rec('T-1', 'project', 'review', 'https://github.com/o/r/pull/9'),
    ]),
    [],
  );
});
