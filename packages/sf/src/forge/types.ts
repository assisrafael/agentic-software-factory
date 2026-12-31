// What the engine needs from a forge for a pull request, its checks and its reviews. One `Forge` is bound to one repository (see `index.ts`).
// Every method throws when the forge call fails, unless it says otherwise; the caller decides what a failure means.

/** A pull request as the engine reads it, in GitHub's field names and values; another forge maps its own to these. */
export type PrView = {
  mergeable?: string;
  mergeStateStatus?: string;
  statusCheckRollup?: any[] | null;
  /** null: the view does not read them, so `readFeedback` is asked on every pass. */
  reviews?: any[] | null;
  comments?: any[] | null;
  headRefOid?: string;
  isDraft?: boolean;
  labels?: { name: string }[] | null;
  /** `OPEN`, `MERGED` or `CLOSED`. */
  state?: string;
};

/** Where a pull request comes from and goes to, to check it is the right one. */
export type PrBranches = { headRefName?: string; baseRefName?: string; isCrossRepository?: boolean };

export type PrMergeInfo = {
  state?: string;
  mergeCommit?: { oid?: string } | null;
  mergedBy?: { login?: string } | null;
};

/** A label; `color` (hex, no `#`) and `description` are used when the label does not exist yet. */
export type PrLabel = { name: string; color: string; description: string };

export type NewPr = { head: string; base: string; title: string; body: string; draft: boolean };

/** A red check. `runId` is the CI run it belongs to, empty when it has none; `headSha` is set when a forge needs it. */
export type Failure = { name: string; workflow: string; url: string; runId: string; headSha?: string };

/** An open code scanning alert. */
export type Alert = { rule: string; path: string; line: number | null; message: string };

export type Author = { login?: string; is_bot?: boolean; type?: string } | null | undefined;
/** A review, with `state` in GitHub's values (`CHANGES_REQUESTED`, `COMMENTED`, `APPROVED`, ...). */
export type PrReview = { id?: string | number; author?: Author; body?: string; state?: string; submittedAt?: string };
/** An inline review comment; `pull_request_review_id` matches its review's `id`. */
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

/** A review thread; `first` is the id of the inline comment that started it. */
export type PrThread = { id: string; resolved: boolean; first: string };

/** Answering and resolving inline review threads. */
export interface Threads {
  reply(pr: string, commentId: string, body: string): Promise<void>;
  list(pr: string): Promise<PrThread[]>;
  resolve(threadId: string): Promise<void>;
}

/** `pr` is what the task records: the pull request's URL or number. */
export interface Forge {
  /** Names the failing step in publish messages; `gh` also means a GitHub issue is closed by a "Fixes" line. */
  readonly tool: 'gh' | 'forgejo';
  /** URL of the branch's pull request; throws when it has none. */
  findPr(branch: string): Promise<string>;
  readBranches(pr: string): Promise<PrBranches>;
  /** Returns the URL of the new pull request. */
  createPr(p: NewPr): Promise<string>;
  updatePr(pr: string, p: { title: string; body: string }): Promise<void>;
  view(pr: string): Promise<PrView>;
  /** `OPEN`, `MERGED` or `CLOSED`. */
  state(pr: string): Promise<string>;
  /** Creates the label when needed and puts it on the pull request. */
  addLabel(pr: string, label: PrLabel): Promise<void>;
  removeLabel(pr: string, label: string): Promise<void>;
  setDraft(pr: string, draft: boolean): Promise<void>;
  /**
   * `method` is `merge.pr_method`: merge, squash or rebase. `head` is the approved commit: a forge that can, refuses
   * to merge another one. A refusal throws with the reason on the first line.
   */
  merge(pr: string, method: string, head?: string): Promise<void>;
  /** Closes without merging, leaves the comment and deletes the branch. */
  close(pr: string, comment: string): Promise<void>;
  /** For the trace; null when it cannot be read. */
  mergeInfo(pr: string): Promise<PrMergeInfo | null>;

  /** Re-runs the failed jobs; returns how many re-runs started (one that cannot be started is skipped). */
  rerunFailed(failed: Failure[]): Promise<number>;
  /** The failing step's name and the job's raw log; each is empty when it cannot be read. */
  failureLog(failure: Failure): Promise<{ step: string; log: string }>;
  /** Cuts that log to the part to quote; absent: `failureExcerpt` of `ci.ts`, which reads `gh` logs. */
  readonly logExcerpt?: (log: string, step: string) => string;

  /** All reviews and inline comments, and when the pull request was opened. */
  readFeedback(pr: string): Promise<{ reviews: PrReview[]; inline: PrInline[]; createdAt: string }>;
  inlineComments(pr: string): Promise<PrInline[]>;
  /** A plain comment on the pull request. */
  comment(pr: string, body: string): Promise<void>;
  /** Whether the login has write access or more on the repository. */
  canWrite(login: string): Promise<boolean>;

  /** null: the forge cannot reply to or resolve review threads. */
  readonly threads: Threads | null;
  /** Whether CI healing (`ci-heal.ts`, which reads through `gh`) applies to this repository. */
  readonly healing: boolean;
  /** Open code scanning alerts of the pull request's head; null when the forge has none. */
  readonly codeScanningAlerts: ((pr: string) => Promise<Alert[]>) | null;
}
