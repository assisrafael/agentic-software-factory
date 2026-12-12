// The landing queue: per repository, the approved PRs the dispatcher itself will land, in order. Only the head may be
// synced with the base, have conflicts resolved or be merged; the others wait unchanged.
// Order: task priority (high first), then the oldest approval. The approval time lives in .dispatcher/merge-queue.json
// ({ approvals: { "<task>": { sha, at } }, position: { "<task>": { pos, total, head } } }); the position is also what
// `status` shows.

import fs from 'node:fs';
import type { Config } from '@software-factory/core';
import {
  WITH_GARDENER,
  STATE,
  runnable,
  git,
  gitOk,
  repoOf,
  mergeModeOf,
  priorityOf,
  baseBranch,
  taskStore,
} from './lib.ts';
import type { Task } from './lib.ts';
import { protectedHits } from './merge.ts';

export const QUEUE_FILE = `${STATE}/merge-queue.json`;
type Approval = { sha: string; at: number };
type Position = { pos: number; total: number; head: string };
type Store = { approvals: Record<string, Approval>; position: Record<string, Position> };

function load(): Store {
  try {
    const s = JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8'));
    return { approvals: s.approvals ?? {}, position: s.position ?? {} };
  } catch {
    return { approvals: {}, position: {} };
  }
}
function save(s: Store): void {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(`${QUEUE_FILE}.tmp`, JSON.stringify(s));
    fs.renameSync(`${QUEUE_FILE}.tmp`, QUEUE_FILE);
  } catch {
    /* the status just shows no position */
  }
}

/** Where a task stands in its repo's queue (for `status`), or null when it is not queued. */
export function queuePosition(task: string): Position | null {
  return load().position[task] ?? null;
}

/** A clean sync carried the approval over to a new tip: keep the approval time, so the task keeps its place. */
export function carryApproval(task: string, sha: string): void {
  const s = load();
  if (!s.approvals[task]) return;
  s.approvals[task].sha = sha;
  save(s);
}

export type Queues = {
  /** repo -> task names, head first */
  byRepo: Map<string, string[]>;
  headOf: (t: Task) => string | null;
  /** true when the task is in a queue and is not its head */
  isWaiting: (t: Task) => boolean;
};

export async function computeQueues(cfg: Config, persist: boolean): Promise<Queues> {
  const store = load();
  const now = Date.now();
  const groups = new Map<string, { t: Task; at: number }[]>();
  const seen = new Set<string>();
  for (const t of taskStore.list(WITH_GARDENER)) {
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch || !pr) continue;
    if (mergeModeOf(t, cfg) !== 'auto' || t.fm.review_verdict !== 'approved') continue;
    if (t.fm.ci_state === 'red') continue;
    try {
      if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
      const tip = await git(repo, 'rev-parse', branch);
      if (t.fm.reviewed_sha !== tip) continue;
      if ((await protectedHits(t, cfg, repo, branch, await baseBranch(repo, cfg))).length) continue;
      const prev = store.approvals[t.name];
      const ap: Approval = prev && prev.sha === tip ? prev : { sha: tip, at: now };
      store.approvals[t.name] = ap;
      seen.add(t.name);
      const list = groups.get(repo) ?? [];
      list.push({ t, at: ap.at });
      groups.set(repo, list);
    } catch {
      /* cannot tell: not in the queue */
    }
  }
  for (const k of Object.keys(store.approvals)) if (!seen.has(k)) delete store.approvals[k];
  const byRepo = new Map<string, string[]>();
  store.position = {};
  for (const [repo, list] of groups) {
    list.sort((a, b) => priorityOf(b.t) - priorityOf(a.t) || a.at - b.at || a.t.name.localeCompare(b.t.name));
    const order = list.map((x) => x.t.name);
    byRepo.set(repo, order);
    order.forEach((n, i) => (store.position[n] = { pos: i + 1, total: order.length, head: order[0]! }));
  }
  if (persist) save(store);
  const info = (t: Task) => store.position[t.name] ?? null;
  return {
    byRepo,
    headOf: (t) => info(t)?.head ?? null,
    isWaiting: (t) => {
      const p = info(t);
      return !!p && p.pos > 1;
    },
  };
}
