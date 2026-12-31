// Waiting-state log lines: logged once, again only after they changed or went away for a pass.

/** Lines of a "waiting" state: logged once, again only after the line changed or went away for a pass. Plain substring checks, no backtracking. */
const WAITING_PARTS = [
  ': eligible, waiting for a',
  ': eligible, no free agent slot',
  ': eligible, scout is guessing',
  ': held, overlaps',
  ': ready, but project',
  ': approved, waiting for a planner',
  ': approved, no free agent slot',
  ' task(s) waiting on dependencies',
  ' task(s) eligible, but',
  'low memory: below dispatcher.min_free_mb',
];
export const WAITING_LINE = {
  test(l: string): boolean {
    if (WAITING_PARTS.some((p) => l.includes(p))) return true;
    if (l.includes(': eligible, but ') && (l.includes(' holds new agents') || l.includes(' is paused'))) return true;
    if (/: retry \d+ waits/.test(l)) return true;
    return l.includes('CI on PR ') && l.endsWith('; waiting');
  },
};

/** Drops the waiting lines a pass repeats from the pass before; returns the lines to log and the set to pass to the next call. */
export function logOnce(lines: string[], previous: ReadonlySet<string>): { out: string[]; seen: Set<string> } {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lines) {
    if (WAITING_LINE.test(l)) {
      seen.add(l);
      if (previous.has(l)) continue;
    }
    out.push(l);
  }
  return { out, seen };
}
