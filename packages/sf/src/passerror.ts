// A scheduling pass that keeps throwing must not loop quietly: the error is written to
// .dispatcher/error.json (shown under NEEDS YOU, in `status` and in the watch view), cleared by
// the first good pass, and after `dispatcher.max_pass_failures` in a row the dispatcher stops.

import fs from 'node:fs';
import path from 'node:path';
import { STATE } from './lib.ts';

export const ERROR_FILE = path.join(STATE, 'error.json');

export interface PassError {
  at: string;
  count: number;
  message: string;
}

export function readPassError(file = ERROR_FILE): PassError | null {
  try {
    const e = JSON.parse(fs.readFileSync(file, 'utf8'));
    return typeof e?.count === 'number' ? (e as PassError) : null;
  } catch {
    return null;
  }
}

export const passErrorLine = (e: PassError): string =>
  `dispatcher pass failed ${e.count} time${e.count === 1 ? '' : 's'} in a row (last ${e.at}): ${e.message}`;

export interface PassOutcome {
  lines: string[];
  failures: number;
  /** True once `failures` reached the limit: the caller logs `lines` and exits non-zero. */
  stop: boolean;
}

/** Runs one pass, tracking consecutive failures; `failures` is the count before this call. */
export async function guardedPass(
  run: () => string[] | Promise<string[]>,
  failures: number,
  max: number,
  log: (s: string) => void,
  now: () => string = () => new Date().toISOString(),
  file = ERROR_FILE,
): Promise<PassOutcome> {
  try {
    const lines = await run();
    if (failures > 0 || fs.existsSync(file)) fs.rmSync(file, { force: true });
    return { lines, failures: 0, stop: false };
  } catch (e) {
    const count = failures + 1;
    const message = e instanceof Error ? e.message : String(e);
    log(`pass failed (${count} in a row): ${(e instanceof Error && e.stack) || message}`);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ at: now(), count, message }));
    } catch {
      /* the log line above remains */
    }
    const stop = count >= Math.max(1, max);
    if (stop)
      log(`stopping: ${count} consecutive failed passes (dispatcher.max_pass_failures); last error: ${message}`);
    return { lines: [], failures: count, stop };
  }
}
