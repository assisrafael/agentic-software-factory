import fs from 'node:fs';
import { EventEmitter } from 'node:events';

// Agents the dispatcher started itself announce their exit here (see spawnClaude), so the sleep ends at once.
export const agentExits = new EventEmitter();

export type SleepOptions = {
  beat: () => void;
  shouldWake: () => boolean;
  stepMs?: number; // safety-net interval: heartbeat + shouldWake (orphaned agents, other containers)
  watch?: string[]; // files/folders whose change wakes the sleep (stop file, config, record folders)
  debounceMs?: number;
  watchers?: boolean; // false simulates a filesystem without events
};

// The dispatcher's sleep between passes: ends at `end`, or earlier on a watched change, an agent exit
// or when `shouldWake()` is true. `shouldWake` is checked on every event and every safety-net step; the
// step also refreshes the heartbeat so other containers see the dispatcher as live.
export async function sleepUntil(
  end: number,
  { beat, shouldWake, stepMs = 15e3, watch = [], debounceMs = 20, watchers = true }: SleepOptions,
): Promise<boolean> {
  if (Date.now() >= end) return false;
  beat();
  if (shouldWake()) return true;
  const cleanup: Array<() => void> = [];
  try {
    return await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (woke: boolean) => {
        if (!done) {
          done = true;
          resolve(woke);
        }
      };
      const check = () => {
        try {
          if (shouldWake()) finish(true);
        } catch {
          /* checked again at the next step */
        }
      };

      const deadline = setTimeout(() => finish(false), Math.max(0, end - Date.now()));
      cleanup.push(() => clearTimeout(deadline));

      const safety = setInterval(() => {
        beat();
        check();
      }, stepMs);
      cleanup.push(() => clearInterval(safety));

      let debounce: NodeJS.Timeout | undefined;
      const onEvent = () => {
        clearTimeout(debounce);
        debounce = setTimeout(check, debounceMs);
      };
      cleanup.push(() => clearTimeout(debounce));

      agentExits.on('exit', onEvent);
      cleanup.push(() => agentExits.off('exit', onEvent));

      if (watchers)
        for (const p of watch) {
          try {
            const w = fs.watch(p, onEvent);
            w.on('error', () => {}); // degrade to the safety net
            cleanup.push(() => w.close());
          } catch {
            /* missing path or no inotify: the safety net covers it */
          }
        }
    });
  } finally {
    for (const c of cleanup) c();
  }
}
