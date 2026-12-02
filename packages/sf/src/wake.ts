// The dispatcher's sleep between passes: ends at `end`, or earlier when `shouldWake()` is true.
// Refreshes the heartbeat every step (15s by default) so other containers see it as live.
export async function sleepUntil(
  end: number,
  { beat, shouldWake, stepMs = 15e3 }: { beat: () => void; shouldWake: () => boolean; stepMs?: number },
): Promise<boolean> {
  while (Date.now() < end) {
    beat();
    if (shouldWake()) return true;
    await new Promise((r) => setTimeout(r, Math.min(stepMs, Math.max(0, end - Date.now()))));
  }
  return false;
}
