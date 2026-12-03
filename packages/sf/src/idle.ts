import type { Config } from '@software-factory/core';

// The loop exits when nothing is left to do only if `dispatcher.exit_when_idle` is set
// (one-shot runs); by default an idle dispatcher keeps running until stopped.
// `open` is only evaluated when the setting is on.
export const exitWhenIdle = (cfg: Config, open: () => boolean): boolean =>
  cfg.dispatcher.exit_when_idle === true && !open();
