// Pure mapping from a tracker item to the fields of a task. No network, no files.
import type { MappedTask, TrackerItem, TrackerPriority, TrackerStatus } from './adapter.ts';
import { TRACKER_PRIORITIES, TRACKER_STATUSES } from './adapter.ts';

export interface MapSettings {
  /** Prefix of the stable id, for example `GH`. */
  prefix: string;
  /** Status name to the label that means it (the `tracker.status_labels` setting). */
  status_labels: Record<string, string>;
  /** Priority name to the label that means it (the `tracker.priority_labels` setting). */
  priority_labels: Record<string, string>;
}

/** The stable id of an item: prefix and key, never the title. */
export const taskId = (prefix: string, key: string): string => `${prefix}-${key}`;

const norm = (s: string): string => s.trim().toLowerCase();

function pick<T extends string>(
  labels: string[],
  names: readonly T[],
  map: Record<string, string>,
  what: string,
  notes: string[],
): T | null {
  const have = new Set(labels.map(norm));
  const hits = names.filter((n) => map[n] !== undefined && have.has(norm(map[n])));
  if (hits.length > 1) notes.push(`more than one ${what} label (${hits.join(', ')}); using ${hits[hits.length - 1]}`);
  // With several, the one furthest along the list wins (highest priority, latest status).
  return hits.length ? hits[hits.length - 1]! : null;
}

export interface FactoryBlock {
  /** The project the task belongs to, when the block names one. */
  project: string | null;
  depends_on: string[];
  touches: string[];
  notes: string[];
}

const FENCE = /^(`{3,}|~{3,})\s*factory\s*$/i;

/** Split a flow list `[a, b]` or a bare value into items; returns null when it is not a list. */
function flowList(v: string): string[] | null {
  const t = v.trim();
  if (t === '' || t === '[]') return [];
  if (t.startsWith('[') && t.endsWith(']')) {
    return t
      .slice(1, -1)
      .split(',')
      .map((x) => x.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
  }
  return null;
}

/**
 * Read the fenced factory block at the end of an item body. The block starts with a line of three backticks
 * and the word `factory`, holds `depends_on:` and `touches:` (a flow list or `- item` lines) and must be the last
 * thing in the body. A missing or malformed block gives empty lists and a note, never an error.
 */
export function parseFactoryBlock(body: string): FactoryBlock {
  const empty = (note?: string): FactoryBlock => ({
    project: null,
    depends_on: [],
    touches: [],
    notes: note ? [note] : [],
  });
  const lines = body.replace(/\r\n?/g, '\n').trimEnd().split('\n');
  let open = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (FENCE.test(lines[i]!.trim())) {
      open = i;
      break;
    }
  }
  if (open < 0) return empty('no factory block; no dependencies');
  const fence = lines[open]!.trim().match(FENCE)![1]!;
  const close = lines.length - 1;
  if (close <= open || lines[close]!.trim() !== fence[0]!.repeat(fence.length)) {
    return empty('factory block is not closed at the end of the body; no dependencies');
  }
  const out: FactoryBlock = { project: null, depends_on: [], touches: [], notes: [] };
  let key: 'depends_on' | 'touches' | null = null;
  for (const raw of lines.slice(open + 1, close)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const kv = line.match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
    if (kv) {
      const k = kv[1]!;
      if (k === 'project') {
        key = null;
        out.project = kv[2]!.trim().replace(/^["']|["']$/g, '') || null;
        continue;
      }
      if (k !== 'depends_on' && k !== 'touches') {
        key = null;
        out.notes.push(`factory block: unknown key ${k}; ignoring it`);
        continue;
      }
      const list = flowList(kv[2]!);
      if (list === null) return empty(`factory block: ${k} must be a list; no dependencies`);
      key = k;
      out[k].push(...list);
      continue;
    }
    const item = line.match(/^-\s+(.+)$/);
    if (item && key) {
      out[key].push(item[1]!.trim().replace(/^["']|["']$/g, ''));
      continue;
    }
    return empty('factory block is malformed; no dependencies');
  }
  return out;
}

/** Turn an item into the fields of a task. Dependencies written as a bare key (`12`, `#12`) get the id prefix. */
export function mapItem(item: TrackerItem, s: MapSettings): MappedTask {
  const notes: string[] = [];
  const block = parseFactoryBlock(item.body);
  notes.push(...block.notes);
  const dep = (d: string): string => (/^#?\d+$/.test(d) ? taskId(s.prefix, d.replace('#', '')) : d);
  return {
    id: taskId(s.prefix, item.key),
    title: item.title.trim(),
    priority: pick<TrackerPriority>(item.labels, TRACKER_PRIORITIES, s.priority_labels, 'priority', notes),
    status: pick<TrackerStatus>(item.labels, TRACKER_STATUSES, s.status_labels, 'status', notes),
    project: block.project,
    depends_on: [...new Set(block.depends_on.map(dep))],
    touches: [...new Set(block.touches)],
    notes,
  };
}
