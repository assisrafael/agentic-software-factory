import { defaultRunner, run } from './runner.ts';
import type { CiRun, Commit, MergedPr, ReadOptions, Result } from './types.ts';

export * from './types.ts';
export { defaultRunner, isReadOnly } from './runner.ts';

const REC = '\x1e';
const FLD = '\x1f';
const END = '\x1d';
const LOG_FORMAT = `--format=${REC}%H${FLD}%cI${FLD}%P${FLD}%s${FLD}%b${END}`;

export function parseCommits(out: string): Commit[] {
  const commits: Commit[] = [];
  for (const rec of out.split(REC)) {
    if (!rec.trim()) continue;
    const end = rec.indexOf(END);
    const head = end < 0 ? rec : rec.slice(0, end);
    const [sha = '', date = '', parents = '', subject = '', body = ''] = head.split(FLD);
    const files = (end < 0 ? '' : rec.slice(end + 1))
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    commits.push({
      sha,
      date,
      subject,
      body: body.trim(),
      parents: parents.split(' ').filter(Boolean),
      files,
    });
  }
  return commits;
}

/** Commits on the base branch's first-parent history, newest first. */
export async function readCommits(opts: ReadOptions & { branch?: string } = {}): Promise<Result<Commit[]>> {
  const args = ['log', '--first-parent', '--name-only', LOG_FORMAT];
  if (opts.since) args.push(`--since=${opts.since}`);
  args.push(opts.branch ?? 'main');
  const r = await run(opts.runner ?? defaultRunner, 'git', args, opts.repo ?? process.cwd());
  return r.ok ? { ok: true, data: parseCommits(r.data) } : r;
}

/** `SFM-0004` from `task/SFM-0004-git-and-gh-readers` or from a title like `SFM-0004: ...`. */
export function taskIdFor(branch: string, title: string): string | null {
  const id = /^[A-Z][A-Z0-9]*-\d+/;
  const b = branch.match(/^task\/(.+)$/)?.[1];
  const fromBranch = b?.match(id)?.[0];
  if (fromBranch) return fromBranch;
  return title.match(/\b[A-Z][A-Z0-9]*-\d+\b/)?.[0] ?? null;
}

type RawPr = {
  number: number;
  title: string;
  mergeCommit?: { oid?: string } | null;
  mergedAt: string;
  headRefName: string;
  files?: { path: string }[];
  body?: string;
  labels?: { name: string }[];
};

export function parsePrs(json: string): MergedPr[] {
  const raw = JSON.parse(json) as RawPr[];
  return raw.map((p) => ({
    number: p.number,
    title: p.title,
    mergeCommit: p.mergeCommit?.oid ?? null,
    mergedAt: p.mergedAt,
    branch: p.headRefName,
    files: (p.files ?? []).map((f) => f.path),
    body: p.body ?? '',
    labels: (p.labels ?? []).map((l) => l.name),
    taskId: taskIdFor(p.headRefName, p.title),
  }));
}

export async function readMergedPrs(opts: ReadOptions = {}): Promise<Result<MergedPr[]>> {
  const args = [
    'pr',
    'list',
    '--state',
    'merged',
    '--limit',
    '500',
    '--json',
    'number,title,mergeCommit,mergedAt,headRefName,files,body,labels',
  ];
  if (opts.since) args.push('--search', `merged:>=${opts.since.slice(0, 10)}`);
  const r = await run(opts.runner ?? defaultRunner, 'gh', args, opts.repo ?? process.cwd());
  if (!r.ok) return r;
  try {
    return { ok: true, data: parsePrs(r.data) };
  } catch {
    return { ok: false, unavailable: 'gh returned unparseable output' };
  }
}

type RawRun = { headSha: string; conclusion?: string; createdAt: string; workflowName: string };

export function parseRuns(json: string): CiRun[] {
  return (JSON.parse(json) as RawRun[]).map((x) => ({
    headSha: x.headSha,
    conclusion: x.conclusion || null,
    createdAt: x.createdAt,
    workflow: x.workflowName,
  }));
}

export async function readCiRuns(opts: ReadOptions & { branch?: string } = {}): Promise<Result<CiRun[]>> {
  const args = [
    'run',
    'list',
    '--branch',
    opts.branch ?? 'main',
    '--limit',
    '500',
    '--json',
    'headSha,conclusion,createdAt,workflowName',
  ];
  if (opts.since) args.push('--created', `>=${opts.since.slice(0, 10)}`);
  const r = await run(opts.runner ?? defaultRunner, 'gh', args, opts.repo ?? process.cwd());
  if (!r.ok) return r;
  try {
    return { ok: true, data: parseRuns(r.data) };
  } catch {
    return { ok: false, unavailable: 'gh returned unparseable output' };
  }
}
