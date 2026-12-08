// Ideas: markdown files `I00001-slug.md` in the `ideas/` folder of the factory folder. Pure helpers that take the factory
// root; the dispatcher never reads ideas. Front matter: `status` and `promoted_to` (a list of project ids).

import fs from 'node:fs';
import path from 'node:path';

export const IDEA_STATUSES = ['open', 'discussing', 'parked', 'promoted', 'dropped'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export const IDEA_SECTIONS = ['Summary', 'Decisions', 'Leaning', 'Rejected', 'Open questions', 'Analysis'] as const;

export interface Idea {
  id: string;
  slug: string;
  file: string;
  title: string;
  status: IdeaStatus;
  promoted_to: string[];
  /** Section name -> text (trimmed), in file order. */
  sections: Record<string, string>;
}

const FILE_RE = /^(I\d{5})(?:-(.+))?\.md$/;
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export const ideasDir = (root: string): string => path.join(root, 'ideas');

/** The template of a new idea (`{{title}}` is replaced). */
export const IDEA_TEMPLATE = `---
status: open
promoted_to: []
---

# {{title}}

## Summary

## Decisions

## Leaning

## Rejected

## Open questions

## Analysis
`;

function ideaFiles(root: string): string[] {
  const dir = ideasDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => FILE_RE.test(f))
    .sort();
}

/** The next free id: I plus five digits, one above the highest in use. */
export function nextIdeaId(root: string): string {
  let max = 0;
  for (const f of ideaFiles(root)) max = Math.max(max, Number((FILE_RE.exec(f) as RegExpExecArray)[1]?.slice(1)));
  return `I${String(max + 1).padStart(5, '0')}`;
}

export function slugifyIdea(title: string): string {
  const s = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return s || 'idea';
}

/** Creates a new idea from the template with the next free number; returns it. */
export function createIdea(root: string, title: string): Idea {
  const t = title.trim();
  if (!t || /[\r\n]/.test(t)) throw new Error('an idea needs a one-line title');
  const id = nextIdeaId(root);
  const file = `${id}-${slugifyIdea(t)}.md`;
  fs.mkdirSync(ideasDir(root), { recursive: true });
  fs.writeFileSync(path.join(ideasDir(root), file), IDEA_TEMPLATE.replace('{{title}}', t), { flag: 'wx' });
  return readIdea(root, id) as Idea;
}

function parseList(v: string): string[] {
  return v
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((x) => x.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

function parseIdea(file: string, text: string): Idea {
  const m = FILE_RE.exec(file) as RegExpExecArray;
  const fm: Record<string, string> = {};
  let body = text;
  const f = FM_RE.exec(text);
  if (f) {
    body = text.slice(f[0].length);
    for (const line of (f[1] as string).split(/\r?\n/)) {
      const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
      if (kv) fm[kv[1] as string] = kv[2] as string;
    }
  }
  const rawStatus = (fm.status ?? 'open').replace(/\s+#.*$/, '').trim();
  const status = (IDEA_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as IdeaStatus) : 'open';
  let title = '';
  const sections: Record<string, string> = {};
  let cur: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const t = /^# (.+)$/.exec(line);
    const s = /^## (.+?)\s*$/.exec(line);
    if (t && !title && cur === null) title = (t[1] as string).trim();
    else if (s) {
      cur = s[1] as string;
      sections[cur] = '';
    } else if (cur !== null) sections[cur] += `${line}\n`;
  }
  for (const k of Object.keys(sections)) sections[k] = (sections[k] as string).trim();
  return {
    id: m[1] as string,
    slug: m[2] ?? '',
    file,
    title,
    status,
    promoted_to: fm.promoted_to !== undefined ? parseList(fm.promoted_to) : [],
    sections,
  };
}

/** All ideas, ordered by id; a missing or empty folder gives []. */
export function listIdeas(root: string): Idea[] {
  return ideaFiles(root).map((f) => parseIdea(f, fs.readFileSync(path.join(ideasDir(root), f), 'utf8')));
}

/** One idea by id (`I00001`), or null. */
export function readIdea(root: string, id: string): Idea | null {
  return listIdeas(root).find((i) => i.id === id) ?? null;
}

/**
 * Changes the status and/or `promoted_to` in the front matter only: the body is kept byte for byte, and so are
 * other front matter lines. A missing front matter is added at the top.
 */
export function updateIdea(root: string, id: string, change: { status?: IdeaStatus; promoted_to?: string[] }): Idea {
  const idea = readIdea(root, id);
  if (!idea) throw new Error(`no idea ${id}`);
  if (change.status !== undefined && !(IDEA_STATUSES as readonly string[]).includes(change.status))
    throw new Error(`"${change.status}" is not an idea status (${IDEA_STATUSES.join(', ')})`);
  const p = path.join(ideasDir(root), idea.file);
  const text = fs.readFileSync(p, 'utf8');
  const lines: Record<string, string> = {};
  if (change.status !== undefined) lines.status = `status: ${change.status}`;
  if (change.promoted_to !== undefined) lines.promoted_to = `promoted_to: [${change.promoted_to.join(', ')}]`;
  const f = FM_RE.exec(text);
  let out: string;
  if (!f) out = `---\n${Object.values(lines).join('\n')}\n---\n${text}`;
  else {
    const eol = f[0].includes('\r\n') ? '\r\n' : '\n';
    const fmLines = (f[1] as string).split(/\r?\n/);
    for (const [key, line] of Object.entries(lines)) {
      const i = fmLines.findIndex((l) => l.startsWith(`${key}:`));
      if (i >= 0) fmLines[i] = line;
      else fmLines.push(line);
    }
    const tail = f[0].slice(f[0].lastIndexOf('---') + 3);
    out = `---${eol}${fmLines.join(eol)}${eol}---${tail}${text.slice(f[0].length)}`;
  }
  fs.writeFileSync(p, out);
  return readIdea(root, id) as Idea;
}

export interface IdeaCounts {
  /** ideas that are open or being discussed */
  open: number;
  parked: number;
}

/** Counts for status output; read only on request, never by the dispatcher pass. */
export function ideaCounts(root: string): IdeaCounts {
  const all = listIdeas(root);
  return {
    open: all.filter((i) => i.status === 'open' || i.status === 'discussing').length,
    parked: all.filter((i) => i.status === 'parked').length,
  };
}

/** One line for text output, or null when there are no open or parked ideas. */
export function ideaCountsLine(c: IdeaCounts): string | null {
  return c.open || c.parked ? `ideas: ${c.open} open, ${c.parked} parked` : null;
}
