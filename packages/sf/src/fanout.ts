// Per-task reads and updates with no order between tasks run together on the network lane (`dispatcher.max_network_calls`).
// The caller starts every unit up front and then takes the results in task order, applying task-file writes one by one.
// With a cap of 1 a unit runs only when its result is asked for, so the old sequence of commands is reproduced exactly.

import type { Config } from '@software-factory/core';
import { LaneScheduler } from './lanes.ts';
import { withCmdTask } from './lib.ts';

/** Start `fn` for every item (one unit per task at a time) and return a getter for the result of item `i`. */
export function fanOut<T, R>(
  cfg: Config,
  items: readonly T[],
  taskOf: (item: T) => string,
  fn: (item: T) => Promise<R>,
): (i: number) => Promise<R> {
  const cap = Number(cfg.dispatcher.max_network_calls) || 1;
  if (cap <= 1 || items.length < 2) {
    const memo = new Map<number, Promise<R>>();
    return (i) => {
      let p = memo.get(i);
      if (!p) {
        p = withCmdTask(taskOf(items[i] as T), () => fn(items[i] as T));
        memo.set(i, p);
      }
      return p;
    };
  }
  const lanes = new LaneScheduler({ network: cap, heavy: 1 });
  const results = items.map((item) =>
    lanes.submit('network', taskOf(item), () => withCmdTask(taskOf(item), () => fn(item))),
  );
  for (const p of results) p.catch(() => {}); // a failure is raised where the result is taken
  return (i) => results[i] as Promise<R>;
}
