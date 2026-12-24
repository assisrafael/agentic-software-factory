// Write-back side of the GitHub adapter: one comment on the source issue when the task gets a pull request, and one
// with the result when the task is done. Each is recorded in factory state so it is posted once, even after a restart.
// The issue is never closed here: the pull request body carries a Fixes line and GitHub closes it on merge.
import fs from 'node:fs';
import path from 'node:path';
import { redact } from '@software-factory/core';
import type { Config, Task } from '@software-factory/core';
import { STATE, run } from '../lib.ts';

export const COMMENTS_FILE = path.join(STATE, 'tracker-comments.json');

export interface CommentOptions {
  cwd: string;
  tasks: Task[];
  say: (line: string) => void;
  dry?: boolean;
  stateFile?: string;
  /** Replaceable in tests: runs `gh` with these arguments. */
  gh?: (args: string[], cwd: string) => Promise<string>;
}

const ISSUE = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/issues\/(\d+)\/?$/;
const MAX = 4000;

type State = Record<string, { link?: boolean; result?: boolean }>;

function readState(file: string): State {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function writeState(file: string, s: State): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, file);
}

const why = (e: any): string =>
  String(e?.stderr || e?.message || e)
    .trim()
    .split('\n')[0]!
    .slice(0, 200);

function resultText(t: Task): string {
  let text = '';
  try {
    text = fs.readFileSync(t.file, 'utf8');
  } catch {
    return '';
  }
  const m = /^## Result[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
  return (m?.[1] ?? '').trim();
}

/** Post the link and result comments that are due. Returns "<task>:<kind>" for each posted. Never throws. */
export async function postIssueComments(cfg: Config, o: CommentOptions): Promise<string[]> {
  if (!cfg.tracker.enabled || o.dry) return [];
  const file = o.stateFile ?? COMMENTS_FILE;
  const gh = o.gh ?? ((args, cwd) => run('gh', args, { cwd }));
  const posted: string[] = [];
  try {
    const state = readState(file);
    let dirty = false;
    for (const t of o.tasks) {
      const m = ISSUE.exec(String(t.fm.issue ?? ''));
      if (!m) continue;
      const repo = `${m[1]}/${m[2]}`;
      const mine = (state[t.name] ??= {});
      const post = async (kind: 'link' | 'result', body: string) => {
        try {
          await gh(['api', '-X', 'POST', `repos/${repo}/issues/${m[3]}/comments`, '-f', `body=${redact(body)}`], o.cwd);
          mine[kind] = true;
          dirty = true;
          posted.push(`${t.name}:${kind}`);
          o.say(`tracker: ${t.name} issue #${m[3]} ${kind} comment posted`);
        } catch (e) {
          o.say(`tracker: could not post the ${kind} comment on issue #${m[3]} for ${t.name} (will retry): ${why(e)}`);
        }
      };
      const pr = String(t.fm.pr ?? '').trim();
      if (pr && !mine.link) await post('link', `Pull request: ${pr}`);
      if (String(t.fm.status) === 'done' && !mine.result) {
        const r = resultText(t);
        if (r) await post('result', `Done. Result:\n\n${r.length > MAX ? `${r.slice(0, MAX)}…` : r}`);
      }
    }
    if (dirty) writeState(file, state);
  } catch (e) {
    o.say(`tracker: issue comments failed: ${why(e)}`);
  }
  return posted;
}
