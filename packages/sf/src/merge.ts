// Merge stage of the dispatcher: lands approved branches on the base branch. This file only re-exports; the code lives in
//   merge-util.ts       shared helpers, protected-path match, tip push
//   merge-conflicts.ts  resolver start, resolve by hand, automatic resolution of generated files
//   merge-land.ts       landing a PR, syncing a branch with the base
//   merge-ci.ts         CI verdicts, free re-runs, fix-task gate, send-back of a red PR
//   merge-signals.ts    the PR pass and the do-not-merge guard
//   merge-queue.ts      releases, hold for a human and the merge entry point

export { pushTip, protectedHits } from './merge-util.ts';
export { rebuild, resolveConflict, resolveNow, autoResolveGenerated } from './merge-conflicts.ts';
export { landPr, syncBranch, syncPr } from './merge-land.ts';
export { applyFixGate, fixPrRed } from './merge-ci.ts';
export { PR_STATE_FILE, prSignals } from './merge-signals.ts';
export { RELEASE_FILE, isReleased, releaseTask, mergeApproved } from './merge-queue.ts';
