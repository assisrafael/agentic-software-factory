// The graph projection (core's buildGraph) with the engine's phases, written to
// `.dispatcher/graph.json` each pass and read by `view graph`. Read-only: nothing decides from it.

import fs from 'node:fs';
import path from 'node:path';
import { buildGraph, graphToDot } from '@software-factory/core';
import type { Config, Graph } from '@software-factory/core';
import { depRefs, resolveDep } from '@software-factory/core';
import { CONTROL, STATE, taskStore } from './lib.ts';
import { blockedBy, inflightFootprints, inflightFootprintsSync } from './overlap.ts';
import { phaseOf, readPrStates } from './phase.ts';

export const GRAPH_FILE = path.join(STATE, 'graph.json');

export function currentGraph(cfg: Config): Graph {
  const tasks = taskStore.list();
  const prStates = readPrStates();
  const inflight = inflightFootprintsSync(tasks, cfg);
  return buildGraph({ control: CONTROL }, { phaseOf: (t) => phaseOf(t, { tasks, cfg, prStates, inflight }) });
}

/** The graph for the pass: the git reads (footprints, overlap holds) are awaited instead of blocking. */
async function passGraph(cfg: Config): Promise<Graph> {
  const tasks = taskStore.list();
  const prStates = readPrStates();
  const inflight = await inflightFootprints(tasks, cfg);
  const holds = new Map<string, string | null>();
  for (const t of tasks)
    if (t.fm.status === 'todo' && !depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== 'done').length)
      holds.set(t.name, (await blockedBy(t, inflight, cfg))?.by ?? null);
  return buildGraph({ control: CONTROL }, { phaseOf: (t) => phaseOf(t, { tasks, cfg, prStates, inflight, holds }) });
}

/** Writes graph.json atomically (temp file, then rename); never throws. */
export async function writeGraphFile(cfg: Config): Promise<void> {
  try {
    const graph = await passGraph(cfg);
    fs.mkdirSync(STATE, { recursive: true });
    const tmp = `${GRAPH_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(graph, null, 2) + '\n');
    fs.renameSync(tmp, GRAPH_FILE);
  } catch {
    /* the projection is optional */
  }
}

/** The stored graph as text, or null when the pass has not written one yet. */
export function readGraphFile(): string | null {
  try {
    return fs.readFileSync(GRAPH_FILE, 'utf8');
  } catch {
    return null;
  }
}

export const graphDot = (cfg: Config): string => graphToDot(currentGraph(cfg));

/** A short text summary of the graph. */
export function graphSummary(g: Graph): string {
  const count = <T extends { type: string }>(xs: T[]): string =>
    Object.entries(xs.reduce<Record<string, number>>((m, x) => ((m[x.type] = (m[x.type] ?? 0) + 1), m), {}))
      .map(([k, n]) => `${n} ${k}`)
      .join(', ');
  const dangling = g.edges.filter((e) => e.dangling).map((e) => `  ${e.from} -${e.type}-> ${e.to}`);
  return [
    `nodes: ${count(g.nodes)}`,
    `edges: ${count(g.edges)}`,
    ...(dangling.length ? ['dangling:', ...dangling] : []),
  ].join('\n');
}
