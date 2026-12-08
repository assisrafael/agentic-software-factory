// The `idea` commands of dispatch.ts: add, list, show, set, park, drop, reopen. Deterministic parts only (numbering,
// status, the one-line reason); the notes in the body are left to people and skills.

import fs from 'node:fs';
import path from 'node:path';
import { IDEA_STATUSES, createIdea, ideasDir, listIdeas, readIdea, updateIdea } from './ideas.ts';
import type { Idea, IdeaStatus } from './ideas.ts';

export const IDEA_USAGE =
  'usage: dispatch.mjs idea add <title> | list [--status <s>] | show <id> | set <id> <status> | park <id> <reason> | drop <id> <reason> | reopen <id> | link <id> <project>';

const REASON_RE = /^Status reason: .*(?:\r?\n|$)/m;

const needIdea = (root: string, id: string | undefined): Idea => {
  if (!id) throw new Error(IDEA_USAGE);
  const i = readIdea(root, id);
  if (!i) throw new Error(`no idea ${id}`);
  return i;
};

const needStatus = (s: string | undefined): IdeaStatus => {
  if (!s || !(IDEA_STATUSES as readonly string[]).includes(s))
    throw new Error(`"${s ?? ''}" is not an idea status (${IDEA_STATUSES.join(', ')})`);
  return s as IdeaStatus;
};

/** Sets the single current "Status reason:" line right under `## Summary` (null removes it); the rest is kept. */
function writeReason(root: string, idea: Idea, reason: string | null): void {
  const p = path.join(ideasDir(root), idea.file);
  let text = fs.readFileSync(p, 'utf8');
  text = text.replace(REASON_RE, '');
  if (reason !== null) {
    const m = /^## Summary[ \t]*\r?\n/m.exec(text);
    if (!m) throw new Error(`idea ${idea.id} has no Summary section`);
    const at = m.index + m[0].length;
    const eol = m[0].endsWith('\r\n') ? '\r\n' : '\n';
    text = `${text.slice(0, at)}Status reason: ${reason}${eol}${text.slice(at)}`;
  }
  fs.writeFileSync(p, text);
}

/** Adds `Idea: ideas/<file>` right under the title of the project's plan (once); everything else is kept. */
function backlink(planPath: string, idea: Idea): void {
  const text = fs.readFileSync(planPath, 'utf8');
  const target = `ideas/${idea.file}`;
  if (new RegExp(`^Idea: ${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*$`, 'm').test(text)) return;
  const m = /^# .*\r?\n/m.exec(text);
  if (!m) throw new Error(`the plan of the project has no title`);
  const at = m.index + m[0].length;
  const eol = m[0].endsWith('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(
    planPath,
    `${text.slice(0, at)}${eol === '\n' ? '\n' : '\r\n'}Idea: ${target}${eol}${text.slice(at)}`,
  );
}

const line = (i: Idea): string => `${i.id}  ${i.status.padEnd(10)}  ${i.title}`;

/** Runs one idea command against the factory folder `root`; returns the text to print, throws on a bad request. */
export function runIdea(root: string, args: string[]): string {
  const [sub, a, ...rest] = args;
  switch (sub) {
    case 'add': {
      const i = createIdea(root, [a, ...rest].filter((x) => x !== undefined).join(' '));
      return `created ${i.id} (${path.join('ideas', i.file)})`;
    }
    case 'list': {
      let filter: IdeaStatus | undefined;
      if (a === '--status') filter = needStatus(rest[0]);
      else if (a !== undefined) throw new Error(IDEA_USAGE);
      const all = listIdeas(root).filter((i) => !filter || i.status === filter);
      return all.length ? all.map(line).join('\n') : 'no ideas';
    }
    case 'show': {
      const i = needIdea(root, a);
      return fs.readFileSync(path.join(ideasDir(root), i.file), 'utf8').trimEnd();
    }
    case 'set': {
      const i = needIdea(root, a);
      const s = needStatus(rest[0]);
      return line(updateIdea(root, i.id, { status: s }));
    }
    case 'park':
    case 'drop': {
      const i = needIdea(root, a);
      const reason = rest.join(' ').trim();
      if (!reason || /[\r\n]/.test(reason)) throw new Error(`idea ${sub} needs a one-line reason`);
      writeReason(root, i, reason);
      return line(updateIdea(root, i.id, { status: sub === 'park' ? 'parked' : 'dropped' }));
    }
    case 'reopen': {
      const i = needIdea(root, a);
      if (i.status !== 'parked' && i.status !== 'dropped')
        throw new Error(`idea ${i.id} is ${i.status}, not parked or dropped`);
      writeReason(root, i, null);
      return line(updateIdea(root, i.id, { status: 'open' }));
    }
    case 'link': {
      const i = needIdea(root, a);
      const pid = rest[0];
      if (!pid || !/^[\w.-]+$/.test(pid)) throw new Error(IDEA_USAGE);
      const plan = path.join(root, 'projects', pid, 'project.md');
      if (!fs.existsSync(plan)) throw new Error(`no project ${pid}`);
      backlink(plan, i);
      const promoted = i.promoted_to.includes(pid) ? i.promoted_to : [...i.promoted_to, pid];
      return line(updateIdea(root, i.id, { status: 'promoted', promoted_to: promoted }));
    }
    default:
      throw new Error(IDEA_USAGE);
  }
}
