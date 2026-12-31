// A read-only projection of the links the factory already has (docs/KNOWLEDGE-GRAPH.md).
// Markdown, git and GitHub stay the sources of truth: nothing reads this graph to decide anything.

import { depRefs, listProjects, resolveDep } from '../tasks/files.ts';
import { fileTaskStore } from '../tasks/store.ts';
import type { TaskPhase } from '../tasks/phase.ts';
import type { FactoryContext, Task } from '../tasks/types.ts';

export const NODE_TYPES = ['project', 'task', 'repo', 'branch', 'worktree', 'pr', 'commit', 'file'] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export const EDGE_TYPES = [
  'member_of',
  'depends_on',
  'blocked_by',
  'in_repo',
  'on_branch',
  'in_worktree',
  'has_pr',
  'based_on',
  'reviewed_at',
  'touches',
  'held_by',
  'waiting_on',
] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];

export interface GraphNode {
  /** `<type>:<key>`, unique in the graph. */
  id: string;
  type: NodeType;
  /** Display name. */
  label: string;
  /** Type-specific facts (status, phase, title, ...). */
  [k: string]: unknown;
}

export interface GraphEdge {
  from: string;
  to: string;
  type: EdgeType;
  /** True when the target does not exist (a renamed or missing task). */
  dangling?: true;
  /** A computed edge (held_by, waiting_on): derived each pass, not stored anywhere. */
  computed?: true;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  computedAt: string;
}

export interface GraphOptions {
  /** The phase of a task, from the engine (agent records, PR states, footprints). Without it no computed edges. */
  phaseOf?: (task: Task) => TaskPhase;
  /** For tests. */
  now?: Date;
}

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));
const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim()).filter(Boolean);

/** Builds the graph of projects, tasks, repos, branches, worktrees, PRs, commits and files. */
export function buildGraph(ctx: FactoryContext, opts: GraphOptions = {}): Graph {
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const node = (type: NodeType, key: string, label: string, extra: Record<string, unknown> = {}): string => {
    const id = `${type}:${key}`;
    if (!nodes.has(id)) nodes.set(id, { id, type, label, ...extra });
    return id;
  };
  const edge = (from: string, to: string, type: EdgeType, extra: Partial<GraphEdge> = {}): void => {
    edges.push({ from, to, type, ...extra });
  };

  const projects = listProjects(ctx);
  const tasks = fileTaskStore(ctx).list();
  for (const p of projects)
    node('project', p.name, p.title, { projectId: p.id, status: p.status, priority: p.priority });

  const taskIds = new Map<string, string>();
  for (const t of tasks) taskIds.set(t.name, node('task', t.name, t.title, { status: str(t.fm.status) }));

  for (const t of tasks) {
    const id = taskIds.get(t.name) as string;
    const fm = t.fm;
    const n = nodes.get(id) as GraphNode;
    if (t.project) edge(id, `project:${t.project.name}`, 'member_of');
    if (fm.assignee) n.assignee = str(fm.assignee);

    const repo = str(fm.repo);
    if (repo) edge(id, node('repo', repo, repo), 'in_repo');
    const branch = str(fm.branch);
    if (branch) edge(id, node('branch', `${repo}:${branch}`, branch, { repo }), 'on_branch');
    const worktree = str(fm.worktree);
    if (worktree) edge(id, node('worktree', worktree, worktree), 'in_worktree');
    const pr = str(fm.pr);
    if (pr) edge(id, node('pr', pr, pr), 'has_pr');
    for (const [field, type] of [
      ['base_sha', 'based_on'],
      ['reviewed_sha', 'reviewed_at'],
    ] as const) {
      const sha = str(fm[field]);
      if (sha) edge(id, node('commit', sha, sha.slice(0, 7), { repo }), type);
    }
    for (const f of list(fm.touches)) edge(id, node('file', `${repo}:${f}`, f, { repo }), 'touches');

    for (const ref of depRefs(t)) {
      const target = resolveDep(tasks, ref);
      if (target) edge(id, taskIds.get(target.name) as string, 'depends_on');
      else edge(id, `task:${ref}`, 'depends_on', { dangling: true });
    }
    const bd = str(fm.blocked_dep);
    if (bd) {
      const target = resolveDep(tasks, bd);
      if (target) edge(id, taskIds.get(target.name) as string, 'blocked_by');
      else edge(id, `task:${bd}`, 'blocked_by', { dangling: true });
    }

    if (opts.phaseOf) {
      const ph = opts.phaseOf(t);
      n.phase = ph.phase;
      if (ph.by) {
        const target = resolveDep(tasks, ph.by);
        if (target) edge(id, taskIds.get(target.name) as string, 'held_by', { computed: true });
        else edge(id, `task:${ph.by}`, 'held_by', { computed: true, dangling: true });
      }
      for (const d of ph.deps ?? []) {
        const target = resolveDep(tasks, d);
        if (target) edge(id, taskIds.get(target.name) as string, 'waiting_on', { computed: true });
        else edge(id, `task:${d}`, 'waiting_on', { computed: true, dangling: true });
      }
    }
  }

  return { nodes: [...nodes.values()], edges, computedAt: (opts.now ?? new Date()).toISOString() };
}

const dotStr = (s: string): string =>
  `"${s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ')}"`;

/** The graph as Graphviz DOT. Dangling targets are drawn as dashed red boxes, computed edges dashed. */
export function graphToDot(g: Graph): string {
  const lines = ['digraph factory {', '  rankdir=LR;', '  node [fontname="sans-serif"];'];
  const known = new Set(g.nodes.map((n) => n.id));
  for (const n of g.nodes)
    lines.push(`  ${dotStr(n.id)} [label=${dotStr(n.label)}, shape=${n.type === 'task' ? 'box' : 'ellipse'}];`);
  for (const id of new Set(g.edges.filter((e) => !known.has(e.to)).map((e) => e.to)))
    lines.push(`  ${dotStr(id)} [label=${dotStr(id)}, shape=box, style=dashed, color=red];`);
  for (const e of g.edges) {
    const style = e.dangling ? ', style=dashed, color=red' : e.computed ? ', style=dashed' : '';
    lines.push(`  ${dotStr(e.from)} -> ${dotStr(e.to)} [label=${dotStr(e.type)}${style}];`);
  }
  lines.push('}');
  return lines.join('\n') + '\n';
}
