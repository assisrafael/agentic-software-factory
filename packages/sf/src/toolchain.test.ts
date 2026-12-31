import assert from 'node:assert/strict';
import { test } from 'node:test';

test('the node:test runner runs TypeScript', () => {
  const sum: number = 1 + 1;
  assert.equal(sum, 2);
});
