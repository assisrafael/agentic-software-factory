import type { Config } from '@software-factory/core';

// The loop exits when nothing is left to do only if `dispatcher.exit_when_idle` is set
// (one-shot runs); by default an idle dispatcher keeps running until stopped.
// `open` is only evaluated when the setting is on.
export const exitWhenIdle = (cfg: Config, open: () => boolean): boolean =>
  cfg.dispatcher.exit_when_idle === true && !open();

/** What the dispatcher knows when it asks whether a gardener run may start. */
export interface GardenerGate {
  /** Agent slots still free (max_parallel_workers minus running agents). */
  freeSlots: number;
  /** Todo tasks that are ready to start (dependencies met). */
  readyTodo: number;
  /** Gardener runs in progress. */
  runningGardeners: number;
  /** Open gardener pull requests. */
  openGardenerPrs: number;
}

export type GardenerStart =
  | { start: true }
  | { start: false; reason: 'no-slot' | 'work-ready' | 'running' | 'pr-open' };

/**
 * A gardener run starts only on spare capacity: a free slot, no ready todo task, no gardener running and no
 * gardener pull request open. There is no timer. This only decides a start: a run that has started is never
 * stopped because work becomes ready.
 */
export const gardenerMayStart = (g: GardenerGate): GardenerStart => {
  if (g.runningGardeners > 0) return { start: false, reason: 'running' };
  if (g.openGardenerPrs > 0) return { start: false, reason: 'pr-open' };
  if (g.readyTodo > 0) return { start: false, reason: 'work-ready' };
  if (g.freeSlots < 1) return { start: false, reason: 'no-slot' };
  return { start: true };
};
