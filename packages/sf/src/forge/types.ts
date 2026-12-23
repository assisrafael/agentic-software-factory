// What the engine needs from a forge for a pull request. One `Forge` is bound to one repository (see `index.ts`).
// Every method throws when the forge call fails, unless it says otherwise; the caller decides what a failure means.

/** A pull request as the engine reads it, in GitHub's field names and values; another forge maps its own to these. */
export type PrView = {
  mergeable?: string;
  mergeStateStatus?: string;
  statusCheckRollup?: any[] | null;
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

/** `pr` is what the task records: the pull request's URL or number. */
export interface Forge {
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
  /** `method` is `merge.pr_method`: merge, squash or rebase. */
  merge(pr: string, method: string): Promise<void>;
  /** Closes without merging, leaves the comment and deletes the branch. */
  close(pr: string, comment: string): Promise<void>;
  /** `close` for the commands people run from a terminal, which block. */
  closeSync(pr: string, comment: string): void;
  /** For the trace (blocks); null when it cannot be read. */
  mergeInfoSync(pr: string): PrMergeInfo | null;
}
