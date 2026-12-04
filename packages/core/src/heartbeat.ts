// The dispatcher heartbeat (.dispatcher/heartbeat, epoch seconds) is fresh for this long. The sidebar, `status` and the
// lock takeover from another container all use this one constant; the dispatcher beats at least every
// HEARTBEAT_INTERVAL_S, also during a long git/gh call or a self-update build.
export const HEARTBEAT_FRESH_S = 90;
export const HEARTBEAT_INTERVAL_S = 10;
