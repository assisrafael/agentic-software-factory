/** A finished task, as plain data. The caller maps events and task files onto it. */
export interface FinishedTask {
  name: string;
  /** 'human' tasks are left out of the builder and review figures. */
  assignee?: string;
  project?: string;
  /** Durations of each builder run, in ms. */
  builderRunsMs?: number[];
  /** Durations of each reviewer run, in ms. */
  reviewRunsMs?: number[];
  /** Review rework rounds the task needed. */
  rounds?: number;
  usd?: number;
  /** When the task finished: epoch ms or an ISO date string. */
  finishedAt: number | string;
}

export interface HistoryOptions {
  /** The reference time for recency (epoch ms). Default: Date.now(). */
  now?: number;
  /** A task this many days old counts half as much as one finished now. Default 14. */
  halfLifeDays?: number;
}

export interface HistoryMedians {
  /** Typical total builder time per task (ms), null when there is no data. */
  builderMs: number | null;
  reviewMs: number | null;
  rounds: number | null;
  usd: number | null;
  /** Finished tasks the figures rest on (all kinds, with a valid finish time). */
  taskCount: number;
  /** Agent (non-human) tasks that contributed to the builder, review and rework figures. */
  agentTaskCount: number;
}
