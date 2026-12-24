import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-graph-'));
process.env.FACTORY_CONTROL = control;
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
write('config.yml', 'dispatcher:\n  paused: false\n');
write('projects/demo/project.md', '---\nid: DEMO\nstatus: active\n---\n\n# Demo\n');
write('projects/demo/tasks/DEMO-0001-first.md', '---\nstatus: todo\n---\n\n# First\n');
write(
  'projects/demo/tasks/DEMO-0002-second.md',
  '---\nstatus: todo\ndepends_on: [DEMO-0001, DEMO-0007]\n---\n\n# Second\n',
);

const { currentGraph, writeGraphFile, readGraphFile, GRAPH_FILE } = await import('../src/graph.ts');
const { loadConfig } = await import('../src/lib.ts');

test('the engine graph has computed waiting_on edges and a dangling one', () => {
  const g = currentGraph(loadConfig());
  const e = g.edges.filter((x) => x.from === 'task:DEMO-0002-second');
  assert.ok(e.some((x) => x.type === 'waiting_on' && x.to === 'task:DEMO-0001-first' && x.computed));
  assert.ok(e.some((x) => x.type === 'depends_on' && x.to === 'task:DEMO-0007' && x.dangling));
});

test('graph.json is written atomically and read back', async () => {
  await writeGraphFile(loadConfig());
  assert.ok(fs.existsSync(GRAPH_FILE));
  assert.deepEqual(
    fs.readdirSync(path.dirname(GRAPH_FILE)).filter((f) => f.endsWith('.tmp')),
    [],
  );
  const g = JSON.parse(readGraphFile() as string);
  assert.ok(g.nodes.some((n: { id: string }) => n.id === 'project:demo'));
});

test('dispatch graph --json and --dot', () => {
  const run = (...a: string[]) =>
    execFileSync(process.execPath, [new URL('../src/dispatch.ts', import.meta.url).pathname, 'graph', ...a], {
      env: { ...process.env, FACTORY_CONTROL: control },
      encoding: 'utf8',
    });
  assert.ok(JSON.parse(run('--json')).edges.length > 0);
  assert.match(run('--dot'), /^digraph factory \{/);
  assert.match(run(), /^nodes: /);
});
