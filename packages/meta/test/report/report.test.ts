import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArgError, helpText, parseArgs } from '../../src/report/args.ts';
import { renderJson } from '../../src/report/json.ts';
import { renderMarkdown } from '../../src/report/markdown.ts';
import { unavailable } from '../../src/report/types.ts';
import type { Report } from '../../src/report/types.ts';

const report: Report = {
  title: 'Flow report',
  notes: ['Window: last 30 days'],
  sections: [
    {
      title: 'Throughput',
      metrics: [
        { name: 'Merged tasks', value: 12, unit: 'tasks' },
        { name: 'Status', value: 'ok' },
        unavailable('Median lead time', 'events.jsonl has no `merged` events', 'h'),
      ],
      tables: [
        {
          title: 'By project',
          columns: ['Project', 'Tasks'],
          rows: [
            ['a|b', 3],
            ['c', null],
          ],
        },
      ],
      notes: ['Heuristic: may report false positives'],
    },
    { title: 'CI', metrics: [unavailable('Red rate', 'gh not installed')] },
  ],
};

test('markdown renders metrics, tables, notes and an Unavailable section', () => {
  const md = renderMarkdown(report);
  assert.match(md, /^# Flow report\n\n> Window: last 30 days\n/);
  assert.match(
    md,
    /## Throughput\n\n- Merged tasks: 12 tasks\n- Status: ok\n- Median lead time: unavailable \(events\.jsonl has no `merged` events\)/,
  );
  assert.match(md, /\*\*By project\*\*\n\n\| Project \| Tasks \|\n\| --- \| --- \|\n\| a\\\|b \| 3 \|\n\| c \| — \|/);
  assert.match(md, /> Heuristic: may report false positives/);
  assert.match(
    md,
    /## Unavailable\n\n- Throughput \/ Median lead time: events\.jsonl has no `merged` events\n- CI \/ Red rate: gh not installed\n$/,
  );
});

test('markdown has no Unavailable section when everything is computed', () => {
  const md = renderMarkdown({ title: 'T', sections: [{ title: 'S', metrics: [{ name: 'n', value: 1 }] }] });
  assert.doesNotMatch(md, /Unavailable/);
});

test('json keeps unavailable metrics with null value and reason, in stable key order', () => {
  const out = renderJson(report);
  const data = JSON.parse(out);
  assert.deepEqual(data.sections[0].metrics[2], {
    name: 'Median lead time',
    value: null,
    unit: 'h',
    unavailable: 'events.jsonl has no `merged` events',
  });
  assert.deepEqual(data.sections[0].metrics[0], { name: 'Merged tasks', value: 12, unit: 'tasks', unavailable: null });
  assert.equal(data.sections[1].metrics[0].unavailable, 'gh not installed');
  assert.deepEqual(Object.keys(data), ['title', 'notes', 'sections']);
  assert.deepEqual(Object.keys(data.sections[0]), ['title', 'metrics', 'tables', 'notes']);
  assert.deepEqual(data.sections[0].tables[0].rows, [
    ['a|b', 3],
    ['c', null],
  ]);
  assert.equal(out, renderJson(report));
});

test('a null metric without a reason still gets one', () => {
  const r: Report = { title: 'T', sections: [{ title: 'S', metrics: [{ name: 'x', value: null }] }] };
  assert.match(renderMarkdown(r), /x: no reason given/);
  assert.equal(JSON.parse(renderJson(r)).sections[0].metrics[0].unavailable, 'no reason given');
});

const opts = { bundleDir: '/nowhere/dist', env: { FACTORY_CONTROL: '/ctl' } };

test('parseArgs reads common flags and takes the factory from FACTORY_CONTROL by default', () => {
  const a = parseArgs(['--json'], [], opts);
  assert.equal(a.json, true);
  assert.equal(a.help, false);
  assert.equal(a.factory, '/ctl');
  assert.equal(parseArgs(['--factory', '/other', '--help'], [], opts).factory, '/other');
  assert.equal(parseArgs(['--factory=/x'], [], opts).factory, '/x');
  assert.equal(parseArgs(['--help'], [], opts).help, true);
});

test('parseArgs handles command flags, defaults and positionals', () => {
  const specs = [
    { name: 'window-days', description: 'days', type: 'number' as const, default: 30 },
    { name: 'repo', description: 'repo', type: 'string' as const },
    { name: 'all', description: 'all', type: 'boolean' as const },
  ];
  assert.deepEqual(parseArgs([], specs, opts).flags, { 'window-days': 30 });
  const a = parseArgs(['--window-days', '7', '--repo=o/r', '--all', 'extra'], specs, opts);
  assert.deepEqual(a.flags, { 'window-days': 7, repo: 'o/r', all: true });
  assert.deepEqual(a.positionals, ['extra']);
});

test('parseArgs rejects unknown flags, missing values and bad numbers', () => {
  const specs = [{ name: 'window-days', description: 'days', type: 'number' as const }];
  assert.throws(
    () => parseArgs(['--nope'], [], opts),
    (e) => e instanceof ArgError && /unknown flag: --nope/.test(e.message),
  );
  assert.throws(() => parseArgs(['--window-days'], specs, opts), /needs a value/);
  assert.throws(() => parseArgs(['--window-days', 'x'], specs, opts), /needs a number/);
  assert.throws(() => parseArgs(['--json=1'], [], opts), /takes no value/);
});

test('helpText lists common and command flags', () => {
  const h = helpText('sf-meta x', 'Does x.', [{ name: 'repo', description: 'the repo', type: 'string', default: 'a' }]);
  assert.match(h, /Usage: sf-meta x/);
  assert.match(h, /--json/);
  assert.match(h, /--repo <value>\s+the repo \(default: a\)/);
});
