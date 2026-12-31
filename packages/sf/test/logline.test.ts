import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { logLine, logParts } from '../src/logline.ts';

const names = [
  'FHD-0041-quality-report-count-only-gating-workflows-and-more',
  'T00002-adhoc-thing',
  'old adhoc'.replace(' ', '-'),
];
const f = (l: string) => logLine(logParts(l, names, '2026-12-05'));

describe('logline', () => {
  test('today shows the time and the task ID', () => {
    assert.equal(
      f(
        '[2026-12-05 10:45] FHD-0041-quality-report-count-only-gating-workflows-and-m: CI on PR https://github.com/o/r/pull/159 is not for the current tip yet; waiting',
      ),
      '[10:45 FHD-0041] CI on PR #159 is not for the current tip yet; waiting',
    );
  });
  test('an earlier day shows MM-DD, an earlier year the full date', () => {
    assert.equal(
      f('[2026-12-04 10:45] FHD-0041-quality-report-count-only-gating-workflows-and-more: x'),
      '[12-04 FHD-0041] x',
    );
    assert.equal(f('[2025-12-04 10:45] T00002-adhoc-thing: x'), '[2025-12-04 T00002] x');
  });
  test('ad hoc IDs: T number, old name whole', () => {
    assert.equal(f('[2026-12-05 10:45] T00002-adhoc-thing: x'), '[10:45 T00002] x');
    assert.equal(f('[2026-12-05 10:45] old-adhoc: x'), '[10:45 old-adhoc] x');
  });
  test('a line with no task', () => {
    assert.equal(f('[2026-12-05 10:45] dispatcher started'), '[10:45] dispatcher started');
  });
  test('the button name is the full task name', () => {
    assert.equal(logParts('[2026-12-05 10:45] T00002-adhoc-thing: x', names, '2026-12-05').name, 'T00002-adhoc-thing');
  });
});

describe('logline, Forgejo links', () => {
  test('a pull request link is shortened like a GitHub one, on a sub-path too', () => {
    for (const url of ['http://192.168.68.250:3000/o/r/pulls/7', 'https://example.org/forge/o/r/pulls/7'])
      assert.equal(
        f(`[2026-12-05 10:45] T00002-adhoc-thing: CI on PR ${url} waits`),
        '[10:45 T00002] CI on PR #7 waits',
      );
  });
  test('API routes and other links stay as they are', () => {
    for (const url of ['http://h:3000/api/v1/repos/o/r/pulls/7', 'http://h:3000/o/r/pulls', 'https://h/pulls/7'])
      assert.equal(logParts(url, names, '2026-12-05').text, url);
  });
});

describe('logline, the sidebar copy', () => {
  test('shortens links as logline does', async () => {
    const { logParts: copy } = await import('../hooks/shared.ts');
    for (const line of [
      'CI on PR http://192.168.68.250:3000/o/r/pulls/7 waits',
      'CI on PR https://github.com/o/r/pull/159 waits',
      'http://h:3000/api/v1/repos/o/r/pulls/7',
    ])
      assert.equal(copy(line, names, '2026-12-05').text, logParts(line, names, '2026-12-05').text);
  });
});
