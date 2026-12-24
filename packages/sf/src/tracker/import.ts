// Import labelled issues as task files. Each trusted issue not yet imported becomes one `todo` task named with its
// stable id (`GH-123`); an imported task is never rewritten, so later edits to the issue change nothing.
import path from 'node:path';
import { listProjects } from '@software-factory/core';
import type { Config, TaskStore } from '@software-factory/core';
import type { MappedTask, TrackerItem } from './adapter.ts';
import { fetchLabelledIssues } from './github-read.ts';
import type { FetchResult } from './github-read.ts';
import { mapItem } from './map.ts';

export interface ImportOptions {
  control: string;
  /** A repository folder `gh` runs in to find the GitHub repo. */
  cwd: string;
  store: TaskStore;
  say: (line: string) => void;
  /** Read-only: nothing is fetched or written. */
  dry?: boolean;
  /** Replaceable in tests. */
  fetch?: (cfg: Config, o: { cwd: string; log: (l: string) => void }) => Promise<FetchResult>;
}

const FENCE = /^(`{3,}|~{3,})\s*factory\s*$/i;

/** The issue body without its trailing factory block. */
function visibleBody(body: string): string {
  const lines = body.replace(/\r\n?/g, '\n').trimEnd().split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (FENCE.test(lines[i]!.trim())) return lines.slice(0, i).join('\n').trim();
  }
  return lines.join('\n').trim();
}

const q = (v: string): string => (/^[\w./-]+$/.test(v) ? v : JSON.stringify(v));
const list = (a: string[]): string => `[${a.map(q).join(', ')}]`;

/** The text of a new task file for a mapped issue. */
export function taskText(item: TrackerItem, m: MappedTask, withPriority: boolean): string {
  const fm = ['status: todo'];
  if (withPriority && m.priority) fm.push(`priority: ${m.priority}`);
  fm.push(`depends_on: ${list(m.depends_on)}`, `touches: ${list(m.touches)}`, `issue: ${item.url}`);
  const body = visibleBody(item.body);
  return [
    '---',
    ...fm,
    '---',
    '',
    `# ${m.title.replace(/\s+/g, ' ')}`,
    '',
    '## Goal',
    `Do what issue ${m.id} asks (${item.url}).`,
    '',
    '## Details',
    body || '(the issue has no description)',
    '',
    '## Acceptance criteria',
    `- The request in issue ${m.id} is met.`,
    '',
  ].join('\n');
}

/** Import every trusted labelled issue that has no task yet. Returns the ids imported (or that would be, in a dry run). */
export async function importIssues(cfg: Config, o: ImportOptions): Promise<string[]> {
  if (!cfg.tracker.enabled) return [];
  if (o.dry) {
    o.say('tracker: would import labelled issues');
    return [];
  }
  const done: string[] = [];
  try {
    const got = await (o.fetch ?? fetchLabelledIssues)(cfg, { cwd: o.cwd, log: o.say });
    if (!got.ok) return [];
    const ctx = { control: o.control };
    const projects = listProjects(ctx);
    const all = o.store.list();
    const known = new Set(all.map((t) => t.name));
    const urls = new Set(all.map((t) => String(t.fm.issue ?? '')).filter(Boolean));
    const settings = {
      prefix: 'GH',
      status_labels: cfg.tracker.status_labels,
      priority_labels: cfg.tracker.priority_labels,
    };
    for (const item of got.items) {
      try {
        const m = mapItem(item, settings);
        if (known.has(m.id) || urls.has(item.url)) continue;
        for (const n of m.notes) o.say(`tracker ${m.id}: ${n}`);
        const project = m.project ? projects.find((p) => p.name === m.project || p.id === m.project) : undefined;
        if (m.project && !project) o.say(`tracker ${m.id}: no project "${m.project}"; imported as an ad hoc task`);
        const dir = project ? path.join(project.dir, 'tasks') : path.join(o.control, 'tasks');
        const file = path.join(dir, `${m.id}.md`);
        o.store.create(file, taskText(item, m, !project));
        known.add(m.id);
        done.push(m.id);
        o.say(`tracker: imported ${m.id} (${item.title.trim().slice(0, 60)})`);
      } catch (e) {
        o.say(`tracker: could not import issue ${item.key}: ${(e as Error).message}`);
      }
    }
  } catch (e) {
    o.say(`tracker: import failed: ${(e as Error).message}`);
  }
  return done;
}
