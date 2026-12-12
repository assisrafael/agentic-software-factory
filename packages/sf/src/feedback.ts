// Feedback pass: a person's review on a task's PR becomes rework. For tasks in `review` with a `pr`,
// read the PR's reviews and inline comments (what a person wrote after `feedback_at`), and when some of
// it counts, write it into `## Review` (source: human), withdraw the approval and send the task back.

import fs from 'node:fs';
import { nextReviewRound } from './ci.ts';
import type { Config } from '@software-factory/core';
import type { Act, Say, Task } from './lib.ts';
import {
  ts,
  WITH_GARDENER,
  runnable,
  setApprovedLabel,
  event,
  readRecord,
  isAlive,
  git,
  repoOf,
  run,
  blockedDetail,
  taskStore,
} from './lib.ts';

const num = (v: unknown): number => Number(v) || 0;
const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

type Author = { login?: string; is_bot?: boolean; type?: string } | null | undefined;
export type PrReview = { id?: string | number; author?: Author; body?: string; state?: string; submittedAt?: string };
export type PrInline = {
  id?: number;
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
    inline: { id: string; author: string; path: string; line: string; body: string }[];
  }[];
  count: number;
};

// Every reply the factory posts on a PR carries this marker, so the feedback pass never reads its own words as feedback
// (the factory often acts as the person's own account).
export const MARKER = '<!-- sf-factory -->';
const marked = (s: unknown): boolean => String(s ?? '').includes(MARKER);

const login = (a: Author): string => String(a?.login ?? '');
const isBot = (a: Author): boolean =>
  !!a && (a.is_bot === true || a.type === 'Bot' || /\[bot\]$|-bot$/i.test(login(a)));
const after = (when: string | undefined, since: string): boolean => {
  const t = Date.parse(when ?? '');
  const s = Date.parse(since);
  return Number.isFinite(t) && (!Number.isFinite(s) || t > s);
};

// What counts, as pure data: reviews and inline comments written by a person (not a bot; the account the factory acts as is NOT excluded, since in a single-user setup it is the person's own) after `since`.
// CHANGES_REQUESTED always counts; COMMENTED counts with text or inline comments; APPROVED, DISMISSED, PENDING never do.
export async function selectFeedback(
  reviews: PrReview[],
  inline: PrInline[],
  since: string,
  trusted: (login: string) => boolean | Promise<boolean> = () => true,
  ignored?: Set<string>,
): Promise<Feedback | null> {
  const out: Feedback['reviews'] = [];
  let latest = '';
  for (const r of reviews) {
    const who = login(r.author);
    if (!who || isBot(r.author) || marked(r.body) || !after(r.submittedAt, since)) continue;
    if (!(await trusted(who))) {
      ignored?.add(who);
      continue;
    }
    const state = String(r.state ?? '');
    const theirs: PrInline[] = [];
    for (const c of inline) {
      if (
        String(c.pull_request_review_id ?? '') === String(r.id ?? '') &&
        !isBot(c.user) &&
        !marked(c.body) &&
        String(c.body ?? '').trim() &&
        ((await trusted(login(c.user))) || (ignored?.add(login(c.user)), false))
      )
        theirs.push(c);
    }
    const mine = theirs.map((c) => ({
      id: String(c.id ?? ''),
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
  taskStore.update(file, [{ review: entry }]);
}

const gh = (repo: string, ...a: string[]): Promise<string> => run('gh', a, { cwd: repo });

// `--paginate --slurp` wraps the pages in one outer array; flatten it into a single list.
const pages = (out: string): any[] => {
  const v = JSON.parse(out);
  return Array.isArray(v) ? v.flat() : [];
};

// Reviews and inline comments both come from the REST API, so `pull_request_review_id` and a review's `id` are the same numeric id
// (`gh pr view --json reviews` gives GraphQL node ids that never match).
async function readPr(
  repo: string,
  pr: string,
): Promise<{ reviews: PrReview[]; inline: PrInline[]; createdAt: string }> {
  const n = String(pr).replace(/^.*\//, '');
  const view = JSON.parse(await gh(repo, 'pr', 'view', pr, '--json', 'createdAt'));
  const reviews: PrReview[] = pages(
    await gh(repo, 'api', `repos/{owner}/{repo}/pulls/${n}/reviews`, '--paginate', '--slurp'),
  ).map((r) => ({ id: r.id, author: r.user, body: r.body, state: r.state, submittedAt: r.submitted_at }));
  const inline: PrInline[] = pages(
    await gh(repo, 'api', `repos/{owner}/{repo}/pulls/${n}/comments`, '--paginate', '--slurp'),
  );
  return { reviews, inline, createdAt: String(view.createdAt ?? '') };
}

// Whether a login may steer a builder (`feedback.authors`). `collaborators` asks GitHub for the login's permission on the repo
// (write, maintain or admin pass) and caches the answer briefly; a failed lookup counts as not trusted.
const permCache = new Map<string, { at: number; ok: boolean }>();
const PERM_TTL_MS = 60_000;
export function resetAuthorCache(): void {
  permCache.clear();
}
export function authorCheck(cfg: Config, repo: string): (login: string) => boolean | Promise<boolean> {
  const mode = cfg.feedback?.authors ?? 'collaborators';
  if (Array.isArray(mode)) {
    const allowed = new Set(mode.map((x) => String(x).toLowerCase()));
    return (who) => allowed.has(who.toLowerCase());
  }
  if (mode === 'any') return () => true;
  if (mode !== 'collaborators') {
    const one = String(mode).toLowerCase();
    return (who) => who.toLowerCase() === one;
  }
  return async (who) => {
    const key = `${repo}\0${who.toLowerCase()}`;
    const hit = permCache.get(key);
    if (hit && Date.now() - hit.at < PERM_TTL_MS) return hit.ok;
    let ok = false;
    try {
      const perm = (
        await gh(
          repo,
          'api',
          `repos/{owner}/{repo}/collaborators/${encodeURIComponent(who)}/permission`,
          '--jq',
          '.permission',
        )
      ).trim();
      ok = ['write', 'maintain', 'admin'].includes(perm);
    } catch {
      ok = false;
    }
    permCache.set(key, { at: Date.now(), ok });
    return ok;
  };
}

const live = (t: Task): boolean =>
  ['builders', 'reviewers', 'resolvers'].some((k) => {
    const r = readRecord(k, t.name);
    return !!r && isAlive(r);
  });

const prNumber = (pr: string): string => String(pr).replace(/^.*\//, '');
const threadsOf = (t: Task): string[] =>
  (Array.isArray(t.fm.feedback_threads) ? t.fm.feedback_threads.map(String) : []).filter(Boolean);

// Tell the person their comment was taken in: a reply on each inline thread (and one PR comment for review-level text).
// A failure is logged and never blocks the task. Returns the ids of the threads' root comments.
async function replyTaken(t: Task, repo: string, pr: string, fb: Feedback, text: string): Promise<string[]> {
  const n = prNumber(pr);
  const ids: string[] = [];
  const fail = (e: unknown): void =>
    taskStore.appendLogOnce(t.file, `could not reply on PR ${pr}: ${errMessage(e).split('\n')[0]}`);
  for (const r of fb.reviews) {
    for (const c of r.inline) {
      if (!c.id) continue;
      ids.push(c.id);
      try {
        await gh(
          repo,
          'api',
          '-X',
          'POST',
          `repos/{owner}/{repo}/pulls/${n}/comments/${c.id}/replies`,
          '-f',
          `body=${text}\n\n${MARKER}`,
        );
      } catch (e) {
        fail(e);
      }
    }
  }
  if (fb.reviews.some((r) => r.body)) {
    try {
      await gh(repo, 'pr', 'comment', n, '--body', `${text}\n\n${MARKER}`);
    } catch (e) {
      fail(e);
    }
  }
  return ids;
}

// The builder's per-comment notes in `## Result`: `- <file>:<line> fixed: <what changed>` or `- <file>:<line> not done: <why>`.
export function resultNotes(text: string): { path: string; line: string; fixed: boolean; note: string }[] {
  const idx = text.search(/^## Result[ \t]*$/m);
  if (idx === -1) return [];
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const body = m === -1 ? rest : rest.slice(0, m);
  const out: { path: string; line: string; fixed: boolean; note: string }[] = [];
  for (const l of body.split('\n')) {
    const x = l.match(/^\s*[-*]\s+`?([^\s`:]+)(?::(\d+))?`?:?\s+(fixed|not done)\b\s*[:\-]?\s*(.*)$/i);
    if (x) out.push({ path: x[1]!, line: x[2] ?? '', fixed: x[3]!.toLowerCase() === 'fixed', note: x[4]!.trim() });
  }
  return out;
}

// After the reworked tip is approved: answer each thread with what changed and resolve the ones the builder fixed.
// A thread the builder did not report on, or did not fix, gets a reply and stays open.
async function closeThreads(say: Say, act: Act): Promise<void> {
  for (const t of taskStore.list(WITH_GARDENER)) {
    const ids = threadsOf(t);
    const repo = repoOf(t);
    const pr = t.fm.pr as string | undefined;
    if (
      !ids.length ||
      t.fm.status !== 'review' ||
      t.fm.review_verdict !== 'approved' ||
      !runnable(t) ||
      !repo ||
      !pr ||
      !t.fm.branch ||
      live(t)
    )
      continue;
    let tip = '';
    try {
      tip = await git(repo, 'rev-parse', String(t.fm.branch));
    } catch {
      continue;
    }
    if (t.fm.reviewed_sha !== tip) continue;
    if (act.dry) {
      say(`${t.name}: would answer and resolve ${ids.length} thread(s) on PR ${pr}`);
      continue;
    }
    if (!act.dry) {
      const n = prNumber(pr);
      const notes = resultNotes(fs.readFileSync(t.file, 'utf8'));
      let nodes: { id: string; resolved: boolean; first: string }[] = [];
      let paths = new Map<string, { path: string; line: string }>();
      try {
        paths = new Map(
          pages(await gh(repo, 'api', `repos/{owner}/{repo}/pulls/${n}/comments`, '--paginate', '--slurp')).map((c) => [
            String(c.id),
            { path: String(c.path ?? ''), line: String(c.line ?? c.original_line ?? '') },
          ]),
        );
        const nwo = (await gh(repo, 'repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'))
          .trim()
          .split('/');
        const q =
          'query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved comments(first:1){nodes{databaseId}}}}}}}';
        const res = JSON.parse(
          await gh(
            repo,
            'api',
            'graphql',
            '-f',
            `query=${q}`,
            '-f',
            `o=${nwo[0]}`,
            '-f',
            `r=${nwo[1]}`,
            '-F',
            `n=${n}`,
          ),
        );
        nodes = (res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? []).map((x: any) => ({
          id: String(x.id),
          resolved: !!x.isResolved,
          first: String(x.comments?.nodes?.[0]?.databaseId ?? ''),
        }));
      } catch (e) {
        taskStore.appendLogOnce(
          t.file,
          `could not read the review threads of PR ${pr}: ${errMessage(e).split('\n')[0]}`,
        );
      }
      const sha = tip.slice(0, 7);
      let resolved = 0;
      for (const id of ids) {
        const where = paths.get(id);
        const note = where
          ? notes.find((x) => x.path === where.path && (!x.line || !where.line || x.line === where.line))
          : undefined;
        const text = note
          ? note.fixed
            ? `Addressed in ${sha}${note.note ? `: ${note.note}` : '.'}`
            : `Not changed${note.note ? `: ${note.note}` : '.'} Leaving this thread open for you.`
          : `Reworked in ${sha} and the new tip is approved; the builder left no note for this comment, so I leave the thread open for you.`;
        try {
          await gh(
            repo,
            'api',
            '-X',
            'POST',
            `repos/{owner}/{repo}/pulls/${n}/comments/${id}/replies`,
            '-f',
            `body=${text}\n\n${MARKER}`,
          );
        } catch (e) {
          taskStore.appendLogOnce(t.file, `could not reply on PR ${pr}: ${errMessage(e).split('\n')[0]}`);
          continue;
        }
        const node = nodes.find((x) => x.first === id);
        if (note?.fixed && node && !node.resolved) {
          try {
            await gh(
              repo,
              'api',
              'graphql',
              '-f',
              'query=mutation($t:ID!){resolveReviewThread(input:{threadId:$t}){thread{isResolved}}}',
              '-f',
              `t=${node.id}`,
            );
            resolved++;
          } catch (e) {
            taskStore.appendLogOnce(t.file, `could not resolve a thread on PR ${pr}: ${errMessage(e).split('\n')[0]}`);
          }
        }
      }
      taskStore.setFields(t.file, { feedback_threads: [], updated: ts() });
      taskStore.appendLog(t.file, `answered ${ids.length} review thread(s) on PR ${pr}, resolved ${resolved}`);
      say(`${t.name}: answered ${ids.length} thread(s) on PR ${pr}, resolved ${resolved}`);
    }
  }
}

// Human feedback for one task in `review` with a `pr`: when a person's review counts, send the task back (or block it).
// Returns true when it did. The caller has checked that no agent runs for the task.
export async function feedbackFor(cfg: Config, t: Task, say: Say, act: Act): Promise<boolean> {
  const repo = repoOf(t);
  const pr = t.fm.pr as string | undefined;
  if (t.fm.status !== 'review' || !runnable(t) || !repo || !pr || !fs.existsSync(repo)) return false;
  let data;
  try {
    data = await readPr(repo, String(pr));
  } catch (e) {
    say(`${t.name}: could not read feedback on PR ${pr}: ${errMessage(e).split('\n')[0]}`);
    return false;
  }
  const since = String(t.fm.feedback_at || data.createdAt || '');
  const ignored = new Set<string>();
  const fb = await selectFeedback(data.reviews, data.inline, since, authorCheck(cfg, repo), ignored);
  if (ignored.size && !act.dry)
    act(() =>
      taskStore.appendLogOnce(
        t.file,
        `ignored feedback from ${[...ignored].sort().join(', ')} on PR ${pr}: not allowed by feedback.authors`,
      ),
    );
  if (!fb) return false;
  const round = num(t.fm.rework_round);
  const limit = cfg.reviewer.max_rework_rounds;
  if (act.dry) {
    say(
      `${t.name}: ${fb.count} item(s) of human feedback on PR ${pr} -> would ${round >= limit ? 'block' : 'send back'}`,
    );
    return true;
  }
  appendReview(t.file, feedbackEntry(fb, nextReviewRound(t), String(pr)));
  const taken = await replyTaken(
    t,
    repo,
    String(pr),
    fb,
    round >= limit
      ? 'Taken in, but the rework limit is reached, so a person has to look at this.'
      : `Taken in: rework round ${round + 1} is queued; I will reply here when it is done.`,
  );
  const threads = [...new Set([...threadsOf(t), ...taken])];
  const err = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
  if (err) taskStore.appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${err}`);
  if (round >= limit) {
    say(`${t.name}: human feedback on PR ${pr} after ${round} rework round(s) -> blocked`);
    const why = `human feedback on PR ${pr} (${fb.count} item(s), see ## Review), but the rework limit (reviewer.max_rework_rounds = ${limit}) is reached; needs a human`;
    taskStore.setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'rework_limit',
      blocked_detail: blockedDetail(why),
      review_verdict: 'changes_requested',
      feedback_at: fb.at,
      feedback_threads: threads,
      updated: ts(),
    });
    taskStore.appendLog(t.file, why);
    return true;
  }
  say(`${t.name}: human feedback on PR ${pr} -> todo (rework round ${round + 1})`);
  event('sent_back', t.name, { reason: 'human', round: round + 1 });
  taskStore.setFields(t.file, {
    status: 'todo',
    review_verdict: 'sent_back',
    rework_round: round + 1,
    rework_reason: 'human',
    feedback_at: fb.at,
    feedback_threads: threads,
    updated: ts(),
  });
  taskStore.appendLog(
    t.file,
    `human feedback on PR ${pr} from ${[...new Set(fb.reviews.map((r) => r.author))].join(', ')} (${fb.count} item(s)), sent back for rework round ${round + 1} of ${limit}`,
  );
  return true;
}

// Standalone loop over every task in review (the dispatcher uses the unified pass in merge.ts instead).
// Returns the names of the tasks it sent back or blocked.
export async function collectFeedback(cfg: Config, say: Say, act: Act): Promise<Set<string>> {
  const handled = new Set<string>();
  for (const t of taskStore.list(WITH_GARDENER)) {
    if (t.fm.status !== 'review' || !t.fm.pr || live(t)) continue;
    if (await feedbackFor(cfg, t, say, act)) handled.add(t.name);
  }
  await closeThreads(say, act);
  return handled;
}

export { closeThreads, live as agentLive };
