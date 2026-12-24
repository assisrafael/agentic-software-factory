import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderJson } from '../../src/report/json.ts';
import { renderMarkdown } from '../../src/report/markdown.ts';
import type { Report } from '../../src/report/types.ts';
import { buildOverview, defaultAreas } from '../../src/overview/report.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, '..', 'fixtures', 'cost');
const dist = path.join(here, '..', '..', 'dist', 'overview.mjs');

const fake = (title: string): Report => ({
  title,
  notes: [`${title} note`],
  sections: [
    {
      title: 'S',
      metrics: [
        { name: 'A', value: 3, unit: 'x' },
        { name: 'B', value: null, unavailable: `${title} has no B` },
      ],
    },
  ],
});
const areas = (failing?: string) =>
  ['Delivery', 'Cost', 'Quality', 'Review'].map((name) => ({
    name,
    run: () => {
      if (name === failing) throw new Error('boom');
      return fake(name);
    },
  }));

test('markdown shows every area, headline figures and each unavailable reason', async () => {
  const md = renderMarkdown(await buildOverview(areas()));
  for (const n of ['Delivery', 'Cost', 'Quality', 'Review']) {
    assert.match(md, new RegExp(`## ${n}\\n`));
    assert.match(md, new RegExp(`- S: A: 3 x`));
    assert.match(md, new RegExp(`- ${n} / S: B: ${n} has no B`));
  }
});

test('JSON carries the four areas and unavailable reasons', async () => {
  const j = JSON.parse(renderJson(await buildOverview(areas())));
  assert.deepEqual(
    j.sections.map((s: { title: string }) => s.title),
    ['Delivery', 'Cost', 'Quality', 'Review'],
  );
  assert.equal(j.sections[2].metrics[1].unavailable, 'Quality has no B');
});

test('one failing area leaves the other three shown', async () => {
  const r = await buildOverview(areas('Cost'));
  const md = renderMarkdown(r);
  assert.match(md, /cost report failed: boom/);
  for (const n of ['Delivery', 'Quality', 'Review']) assert.match(md, new RegExp(`- ${n} / S: B:`));
  const cost = r.sections.find((s) => s.title === 'Cost')!;
  assert.equal(cost.metrics![0]!.value, null);
});

test('real areas on the fixture factory: delivery and cost computed, none throws out', async () => {
  const r = await buildOverview(defaultAreas(fixture, 14));
  assert.equal(r.sections.length, 4);
  const cost = r.sections.find((s) => s.title === 'Cost')!;
  assert.equal(cost.metrics!.find((m) => m.name === 'Totals: Output tokens')!.value, 350);
});

test('built overview command runs and prints JSON', () => {
  const out = execFileSync(process.execPath, [dist, '--json', '--factory', fixture], { encoding: 'utf8' });
  assert.equal(JSON.parse(out).title, 'Factory overview');
});
