// The dispatcher's sleep between passes: ends at `end`, or earlier when `shouldWake()` is true.
// Refreshes the heartbeat every step (15s by default) so other containers see it as live.
export async function sleepUntil(end, { beat, shouldWake, stepMs = 15e3 }) {
  while (Date.now() < end) {
    beat();
    if (shouldWake()) return true;
    await new Promise((r) => setTimeout(r, Math.min(stepMs, Math.max(0, end - Date.now()))));
  }
  return false;
}
