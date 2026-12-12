import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildGraph, graphToDot, taskPhase } from '../src/index.ts';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'core-graph-'));
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
write('projects/demo/project.md', '---\nid: DEMO\nstatus: active\n---\n\n# Demo\n');
write('projects/demo/tasks/DEMO-0001-first.md', '---\nstatus: done\nrepo: .\n---\n\n# First\n');
write(
  'projects/demo/tasks/DEMO-0002-second.md',
  '---\nstatus: doing\nrepo: .\ndepends_on: [DEMO-0001]\nbranch: task/DEMO-0002-second\nbase_sha: abcdef1234\ntouches: [src/a.ts]\npr: https://example.com/pr/1\n---\n\n# Second\n',
);
write(
  'projects/demo/tasks/DEMO-0003-third.md',
  '---\nstatus: todo\ndepends_on: [DEMO-0002, DEMO-0009]\nblocked_dep: DEMO-0002\n---\n\n# Third\n',
);

const ctx = { control };
const has = (g: ReturnType<typeof buildGraph>, from: string, to: string, type: string) =>
  g.edges.find((e) => e.from === from && e.to === to && e.type === type);

test('nodes and edges of a small project', () => {
  const g = buildGraph(ctx);
  assert.ok(!Number.isNaN(Date.parse(g.computedAt)));
  const ids = g.nodes.map((n) => n.id);
  for (const id of [
    'project:demo',
    'task:DEMO-0001-first',
    'task:DEMO-0002-second',
    'repo:.',
    'branch:.:task/DEMO-0002-second',
    'pr:https://example.com/pr/1',
    'commit:abcdef1234',
    'file:.:src/a.ts',
  ])
    assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(has(g, 'task:DEMO-0002-second', 'project:demo', 'member_of'));
  assert.ok(has(g, 'task:DEMO-0002-second', 'task:DEMO-0001-first', 'depends_on'));
  assert.ok(has(g, 'task:DEMO-0002-second', 'file:.:src/a.ts', 'touches'));
  assert.ok(has(g, 'task:DEMO-0002-second', 'commit:abcdef1234', 'based_on'));
  assert.ok(has(g, 'task:DEMO-0003-third', 'task:DEMO-0002-second', 'blocked_by'));
});

test('a dangling dependency is flagged, a real one is not', () => {
  const g = buildGraph(ctx);
  assert.equal(has(g, 'task:DEMO-0003-third', 'task:DEMO-0009', 'depends_on')?.dangling, true);
  assert.equal(has(g, 'task:DEMO-0003-third', 'task:DEMO-0002-second', 'depends_on')?.dangling, undefined);
  assert.ok(!g.nodes.some((n) => n.id === 'task:DEMO-0009'));
});

test('computed edges come from the phase', () => {
  const g = buildGraph(ctx, {
    phaseOf: (t) =>
      t.name === 'DEMO-0003-third'
        ? taskPhase(t, { unmetDeps: ['DEMO-0002'] })
        : t.name === 'DEMO-0002-second'
          ? { phase: 'held', by: 'DEMO-0001-first' }
          : taskPhase(t, { unmetDeps: [] }),
  });
  assert.equal(has(g, 'task:DEMO-0003-third', 'task:DEMO-0002-second', 'waiting_on')?.computed, true);
  assert.equal(has(g, 'task:DEMO-0002-second', 'task:DEMO-0001-first', 'held_by')?.computed, true);
  assert.equal(g.nodes.find((n) => n.id === 'task:DEMO-0003-third')?.phase, 'waiting_deps');
  assert.ok(!buildGraph(ctx).edges.some((e) => e.computed));
});

test('--dot has the shape Graphviz expects', () => {
  const dot = graphToDot(buildGraph(ctx));
  assert.match(dot, /^digraph factory \{\n/);
  assert.match(dot, /\}\n$/);
  assert.match(dot, /"task:DEMO-0002-second" -> "task:DEMO-0001-first" \[label="depends_on"\];/);
  assert.match(dot, /"task:DEMO-0009" \[label="task:DEMO-0009", shape=box, style=dashed, color=red\];/);
  assert.equal((dot.match(/\{/g) ?? []).length, (dot.match(/\}/g) ?? []).length);
  for (const line of dot.split('\n').slice(1, -2)) assert.match(line, /;$|^$/);
});
