// Feedback pass: a person's review on a task's PR becomes rework. For tasks in `review` with a `pr`,
// read the PR's reviews and inline comments (what a person wrote after `feedback_at`), and when some of
// it counts, write it into `## Review` (source: human), withdraw the approval and send the task back.

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import type { Config } from '@software-factory/core';
import type { Act, Say, Task } from './lib.ts';
import { ts, listTasks, runnable, setFields, appendLog, setApprovedLabel, event, readRecord, isAlive } from './lib.ts';

const num = (v: unknown): number => Number(v) || 0;
const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

type Author = { login?: string; is_bot?: boolean; type?: string } | null | undefined;
export type PrReview = { id?: string | number; author?: Author; body?: string; state?: string; submittedAt?: string };
export type PrInline = {
  user?: Author;
  body?: string;
  path?: string;
  line?: number | null;
  original_line?: number | null;
  created_at?: string;
  pull_request_review_id?: string | number | null;
};
export type Feedback = {
  at: string;
  reviews: {
    author: string;
    state: string;
    body: string;
    inline: { author: string; path: string; line: string; body: string }[];
  }[];
  count: number;
};

const login = (a: Author): string => String(a?.login ?? '');
const isBot = (a: Author): boolean =>
  !!a && (a.is_bot === true || a.type === 'Bot' || /\[bot\]$|-bot$/i.test(login(a)));
const after = (when: string | undefined, since: string): boolean => {
  const t = Date.parse(when ?? '');
  const s = Date.parse(since);
  return Number.isFinite(t) && (!Number.isFinite(s) || t > s);
};

// What counts, as pure data: reviews and inline comments written by a person (not `self`, not a bot) after `since`.
// CHANGES_REQUESTED always counts; COMMENTED counts with text or inline comments; APPROVED, DISMISSED, PENDING never do.
export function selectFeedback(reviews: PrReview[], inline: PrInline[], since: string, self = ''): Feedback | null {
  const out: Feedback['reviews'] = [];
  let latest = '';
  for (const r of reviews) {
    const who = login(r.author);
    if (!who || who === self || isBot(r.author) || !after(r.submittedAt, since)) continue;
    const state = String(r.state ?? '');
    const mine = inline
      .filter(
        (c) =>
          String(c.pull_request_review_id ?? '') === String(r.id ?? '') &&
          login(c.user) !== self &&
          !isBot(c.user) &&
          String(c.body ?? '').trim(),
      )
      .map((c) => ({
        author: login(c.user),
        path: String(c.path ?? ''),
        line: String(c.line ?? c.original_line ?? ''),
        body: String(c.body).trim(),
      }));
    const body = String(r.body ?? '').trim();
    const counts = state === 'CHANGES_REQUESTED' || (state === 'COMMENTED' && (body || mine.length));
    if (!counts) continue;
    out.push({ author: who, state, body, inline: mine });
    if (!latest || Date.parse(r.submittedAt ?? '') > Date.parse(latest)) latest = String(r.submittedAt);
  }
  if (!out.length) return null;
  return { at: latest, reviews: out, count: out.reduce((n, r) => n + r.inline.length + (r.body ? 1 : 0), 0) };
}

// The `## Review` entry for human feedback. Text is verbatim, quoted so it cannot be mistaken for the entry's own structure.
export function feedbackEntry(fb: Feedback, round: number, pr: string): string {
  const quote = (s: string): string =>
    s
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n');
  const lines = [
    `### Round ${round} (${ts()}) - changes_requested`,
    '',
    `source: human (PR ${pr}). Treat every item as must-fix unless its text says otherwise.`,
    '',
  ];
  for (const r of fb.reviews) {
    lines.push(`- ${r.author} (${r.state}):`);
    if (r.body) lines.push(quote(r.body).replace(/^/gm, '  '));
    for (const c of r.inline)
      lines.push(`  - ${c.author}, ${c.path}${c.line ? `:${c.line}` : ''}:`, quote(c.body).replace(/^/gm, '    '));
  }
  return lines.join('\n');
}

// Appends `entry` to the `## Review` section (created at the end if missing).
export function appendReview(file: string, entry: string): void {
  const text = fs.readFileSync(file, 'utf8');
  const idx = text.search(/^## Review[ \t]*$/m);
  if (idx === -1) {
    fs.writeFileSync(file, `${text.replace(/\s+$/, '')}\n\n## Review\n\n${entry}\n`);
    return;
  }
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  fs.writeFileSync(file, `${text.slice(0, end).replace(/\s+$/, '')}\n\n${entry}\n${text.slice(end)}`);
}

const gh = (repo: string, ...a: string[]): string =>
  execFileSync('gh', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// Cached for the process, not per repo: the factory uses one account.
let selfLogin: string | null | undefined;
// The account the factory pushes and labels with; its own reviews and comments are not feedback. '' if unknown.
function factoryLogin(repo: string): string {
  if (selfLogin !== undefined && selfLogin !== null) return selfLogin;
  try {
    selfLogin = gh(repo, 'api', 'user', '--jq', '.login').trim();
  } catch {
    selfLogin = null;
    return '';
  }
  return selfLogin;
}
export const resetFeedbackCache = (): void => {
  selfLogin = undefined;
};

// `--paginate --slurp` wraps the pages in one outer array; flatten it into a single list.
const pages = (out: string): any[] => {
  const v = JSON.parse(out);
  return Array.isArray(v) ? v.flat() : [];
};

// Reviews and inline comments both come from the REST API, so `pull_request_review_id` and a review's `id` are the same numeric id
// (`gh pr view --json reviews` gives GraphQL node ids that never match).
function readPr(repo: string, pr: string): { reviews: PrReview[]; inline: PrInline[]; createdAt: string } {
  const n = String(pr).replace(/^.*\//, '');
  const view = JSON.parse(gh(repo, 'pr', 'view', pr, '--json', 'createdAt'));
  const reviews: PrReview[] = pages(
    gh(repo, 'api', `repos/{owner}/{repo}/pulls/${n}/reviews`, '--paginate', '--slurp'),
  ).map((r) => ({ id: r.id, author: r.user, body: r.body, state: r.state, submittedAt: r.submitted_at }));
  const inline: PrInline[] = pages(
    gh(repo, 'api', `repos/{owner}/{repo}/pulls/${n}/comments`, '--paginate', '--slurp'),
  );
  return { reviews, inline, createdAt: String(view.createdAt ?? '') };
}

const live = (t: Task): boolean =>
  ['builders', 'reviewers', 'resolvers'].some((k) => {
    const r = readRecord(k, t.name);
    return !!r && isAlive(r.pid);
  });

// Runs each cycle after the conflict pass. Returns the names of the tasks it sent back or blocked.
export function collectFeedback(cfg: Config, say: Say, act: Act): Set<string> {
  const handled = new Set<string>();
  for (const t of listTasks()) {
    const repo = t.fm.repo as string | undefined;
    const pr = t.fm.pr as string | undefined;
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !pr || !fs.existsSync(repo)) continue;
    if (live(t)) continue;
    let data: ReturnType<typeof readPr>;
    try {
      data = readPr(repo, String(pr));
    } catch (e) {
      say(`${t.name}: could not read feedback on PR ${pr}: ${errMessage(e).split('\n')[0]}`);
      continue;
    }
    const since = String(t.fm.feedback_at || data.createdAt || '');
    const fb = selectFeedback(data.reviews, data.inline, since, factoryLogin(repo));
    if (!fb) continue;
    handled.add(t.name);
    const round = num(t.fm.rework_round);
    const limit = cfg.reviewer.max_rework_rounds;
    if (act.dry) {
      say(
        `${t.name}: ${fb.count} item(s) of human feedback on PR ${pr} -> would ${round >= limit ? 'block' : 'send back'}`,
      );
      continue;
    }
    act(() => {
      appendReview(t.file, feedbackEntry(fb, round + 1, String(pr)));
      const err = setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
      if (err) appendLog(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${err}`);
      if (round >= limit) {
        say(`${t.name}: human feedback on PR ${pr} after ${round} rework round(s) -> blocked`);
        setFields(t.file, {
          status: 'blocked',
          review_verdict: 'changes_requested',
          feedback_at: fb.at,
          updated: ts(),
        });
        appendLog(
          t.file,
          `human feedback on PR ${pr} (${fb.count} item(s), see ## Review), but the rework limit (reviewer.max_rework_rounds = ${limit}) is reached; needs a human`,
        );
        return;
      }
      say(`${t.name}: human feedback on PR ${pr} -> todo (rework round ${round + 1})`);
      event('sent_back', t.name, { reason: 'human', round: round + 1 });
      setFields(t.file, {
        status: 'todo',
        review_verdict: 'sent_back',
        rework_round: round + 1,
        rework_reason: 'human',
        feedback_at: fb.at,
        updated: ts(),
      });
      appendLog(
        t.file,
        `human feedback on PR ${pr} from ${[...new Set(fb.reviews.map((r) => r.author))].join(', ')} (${fb.count} item(s)), sent back for rework round ${round + 1} of ${limit}`,
      );
    });
  }
  return handled;
}
