// Lane scheduler: two capped lanes (network, heavy local) and one unit of work per task at a time.
// Dependency-free. Units of different tasks run together up to the lane's cap; units of the same
// task queue in submission order (a unit holds its task until it settles, whatever its lane).

export type Lane = 'network' | 'heavy';

export interface LaneCaps {
  network: number;
  heavy: number;
}

interface Pending {
  lane: Lane;
  task: string;
  fn: () => Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}

export class LaneScheduler {
  private caps: LaneCaps;
  private queue: Pending[] = [];
  private running: Record<Lane, number> = { network: 0, heavy: 0 };
  private busyTasks = new Set<string>();
  private stopped = false;
  private idleWaiters: Array<() => void> = [];

  constructor(caps: LaneCaps) {
    this.caps = { network: Math.max(1, caps.network | 0), heavy: Math.max(1, caps.heavy | 0) };
  }

  /** Queue a unit. The promise settles with the unit's result or rejects with its failure; other units are unaffected. */
  submit<T>(lane: Lane, task: string, fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ lane, task, fn, resolve: resolve as (v: unknown) => void, reject });
      this.pump();
    });
  }

  /** Stop request: running units finish, queued units start no more and stay unsettled (see `dropQueued`). */
  stop(): void {
    this.stopped = true;
  }

  get isStopped(): boolean {
    return this.stopped;
  }

  /** Reject every unit still queued (call after stop when the caller must not wait on them). Returns how many. */
  dropQueued(reason = 'scheduler stopped'): number {
    const dropped = this.queue.splice(0);
    for (const p of dropped) p.reject(new Error(reason));
    this.notifyIdle();
    return dropped.length;
  }

  /** Counts, for status and tests. */
  stats(): { running: Record<Lane, number>; queued: number } {
    return { running: { ...this.running }, queued: this.queue.length };
  }

  /** Resolves when nothing is running and nothing can start (queue empty, or stopped). */
  idle(): Promise<void> {
    if (this.isIdle()) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private isIdle(): boolean {
    const none = this.running.network + this.running.heavy === 0;
    return none && (this.queue.length === 0 || this.stopped);
  }

  private notifyIdle(): void {
    if (!this.isIdle()) return;
    for (const w of this.idleWaiters.splice(0)) w();
  }

  private pump(): void {
    if (!this.stopped) {
      const blocked = new Set<string>();
      for (let i = 0; i < this.queue.length;) {
        const p = this.queue[i]!;
        if (blocked.has(p.task) || this.running[p.lane] >= this.caps[p.lane] || this.busyTasks.has(p.task)) {
          blocked.add(p.task);
          i++;
          continue;
        }
        this.queue.splice(i, 1);
        this.start(p);
      }
    }
    this.notifyIdle();
  }

  private start(p: Pending): void {
    this.running[p.lane]++;
    this.busyTasks.add(p.task);
    let run: Promise<unknown>;
    try {
      run = Promise.resolve(p.fn());
    } catch (e) {
      run = Promise.reject(e);
    }
    const settle = (): void => {
      this.running[p.lane]--;
      this.busyTasks.delete(p.task);
      this.pump();
    };
    run
      .then(p.resolve, p.reject)
      .then(settle)
      .catch(() => {});
  }
}

// The process-wide heavy local lane: setup commands, builds and merges that run repository hooks.
// At most `dispatcher.max_heavy_commands` run at once, whichever task they belong to; network work is not held.
// A unit here is awaited from inside a task's own work, so it takes a plain slot instead of the per-task queue above.
let heavyCap = 1;
let heavyRunning = 0;
const heavyWaiters: Array<() => void> = [];

/** Apply the configured cap (read live, so a settings change applies on the next unit). */
export function setHeavyCap(cfg: { dispatcher: { max_heavy_commands?: number } }): void {
  heavyCap = Math.max(1, Number(cfg.dispatcher.max_heavy_commands) | 0 || 1);
}

/** Run `fn` on the heavy lane: it waits for a free slot, and a failure or timeout of `fn` propagates unchanged. */
export async function runHeavy<T>(fn: () => Promise<T>): Promise<T> {
  while (heavyRunning >= heavyCap) await new Promise<void>((r) => heavyWaiters.push(r));
  heavyRunning++;
  try {
    return await fn();
  } finally {
    heavyRunning--;
    heavyWaiters.shift()?.();
  }
}
