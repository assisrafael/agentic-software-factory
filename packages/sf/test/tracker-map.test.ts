import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapItem, parseFactoryBlock, taskId, type MapSettings } from '../src/tracker/map.ts';
import type { TrackerItem } from '../src/tracker/adapter.ts';

const settings: MapSettings = {
  prefix: 'GH',
  status_labels: {
    todo: 'factory:todo',
    doing: 'factory:doing',
    review: 'factory:review',
    done: 'factory:done',
    blocked: 'factory:blocked',
  },
  priority_labels: {
    low: 'priority:low',
    medium: 'priority:medium',
    high: 'priority:high',
    critical: 'priority:critical',
  },
};
const item = (o: Partial<TrackerItem> = {}): TrackerItem => ({
  key: '12',
  title: 'Fix it',
  body: '',
  labels: [],
  open: true,
  url: 'u',
  author: 'a',
  ...o,
});

test('id comes from the key, never the title', () => {
  assert.equal(taskId('GH', '12'), 'GH-12');
  assert.equal(mapItem(item({ title: 'A' }), settings).id, mapItem(item({ title: 'Other' }), settings).id);
  assert.equal(mapItem(item(), settings).id, 'GH-12');
});

test('priority and status come from labels', () => {
  const m = mapItem(item({ labels: ['priority:high', 'factory:doing', 'bug'] }), settings);
  assert.equal(m.priority, 'high');
  assert.equal(m.status, 'doing');
  const none = mapItem(item({ labels: ['bug'] }), settings);
  assert.equal(none.priority, null);
  assert.equal(none.status, null);
});

test('renamed labels are read from the settings, old names are not', () => {
  const s = {
    ...settings,
    status_labels: { ...settings.status_labels, todo: 'ready' },
    priority_labels: { ...settings.priority_labels, high: 'P1' },
  };
  const m = mapItem(item({ labels: ['Ready', 'p1'] }), s);
  assert.equal(m.status, 'todo');
  assert.equal(m.priority, 'high');
  assert.equal(mapItem(item({ labels: ['factory:todo', 'priority:high'] }), s).status, null);
});

test('two labels of one kind: the higher wins and a note says so', () => {
  const m = mapItem(item({ labels: ['priority:low', 'priority:critical'] }), settings);
  assert.equal(m.priority, 'critical');
  assert.ok(m.notes.some((n) => n.includes('more than one priority')));
});

test('a valid factory block gives depends_on and touches', () => {
  const body = 'Text\n\n```factory\ndepends_on: [#3, GH-4, JIRA-1]\ntouches:\n  - src/a/\n  - "b.ts"\n```\n';
  const m = mapItem(item({ body }), settings);
  assert.deepEqual(m.depends_on, ['GH-3', 'GH-4', 'JIRA-1']);
  assert.deepEqual(m.touches, ['src/a/', 'b.ts']);
  assert.deepEqual(m.notes, []);
});

test('a missing block gives no dependencies and a note', () => {
  const b = parseFactoryBlock('just text');
  assert.deepEqual([b.depends_on, b.touches], [[], []]);
  assert.equal(b.notes.length, 1);
});

test('malformed blocks give no dependencies and a note, never a throw', () => {
  for (const body of [
    '```factory\ndepends_on: [a]\n',
    '```factory\ndepends_on: a, b\n```',
    '```factory\nthis is not a key\n```',
    '```factory\ndepends_on: [a]\n```\ntrailing text',
  ]) {
    const b = parseFactoryBlock(body);
    assert.deepEqual(b.depends_on, [], body);
    assert.ok(b.notes.length >= 1, body);
  }
});

test('unknown keys are ignored with a note', () => {
  const b = parseFactoryBlock('```factory\nowner: x\ndepends_on: [a]\n```');
  assert.deepEqual(b.depends_on, ['a']);
  assert.equal(b.notes.length, 1);
});
