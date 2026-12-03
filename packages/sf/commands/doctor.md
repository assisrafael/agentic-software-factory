---
description: Check the software factory's tools, credentials, config and dispatcher state (ok/warn/fail per check).
---

# Factory doctor

Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs doctor $ARGUMENTS` from the factory folder (or with `$FACTORY_CONTROL` set). It prints one line per check and exits non-zero when one fails; `--json` prints the same as JSON. Do not use the `asf` plugin and do not write memories.

Reply with the failures and warnings first, each with the fix the line suggests; say "all ok" if there are none.
