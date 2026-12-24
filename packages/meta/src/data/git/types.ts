// Minimal local `Unavailable` result. The shared report format (packages/meta/src/report/) is not
// on main yet; when it lands, replace this with an import of its type.
export type Unavailable = { ok: false; unavailable: string };
export type Data<T> = { ok: true; data: T };
export type Result<T> = Data<T> | Unavailable;

export type RunResult =
  | { ok: true; stdout: string }
  | { ok: false; stdout: string; stderr: string; code: number | string | null };

/** Runs one read-only command. Injected so tests feed recorded output. Never throws. */
export type Runner = (cmd: 'git' | 'gh', args: string[], opts: { cwd: string }) => Promise<RunResult>;

export type Commit = {
  sha: string;
  date: string;
  subject: string;
  body: string;
  parents: string[];
  files: string[];
};

export type MergedPr = {
  number: number;
  title: string;
  mergeCommit: string | null;
  mergedAt: string;
  branch: string;
  files: string[];
  body: string;
  labels: string[];
  /** Task id (e.g. SFM-0004) from the `task/<name>` branch or the title; null when none. */
  taskId: string | null;
};

export type CiRun = {
  headSha: string;
  conclusion: string | null;
  createdAt: string;
  workflow: string;
};

export type ReadOptions = {
  /** Repo folder; default the workspace root (the process cwd). */
  repo?: string;
  /** ISO date (YYYY-MM-DD or full timestamp); only newer entries are returned. */
  since?: string;
  runner?: Runner;
};
