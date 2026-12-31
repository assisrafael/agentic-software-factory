---
description: Check the software factory's projects and tasks against the field registry and graph rules (errors and warnings).
---

# Factory lint

Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs lint $ARGUMENTS` from the factory folder (or with `$FACTORY_CONTROL` set). It prints one line per finding and exits non-zero on an error; `--json` prints the same as JSON. Do not use the `asf` plugin and do not write memories.

Reply with the errors first, then the warnings, each with the fix; say "no problems" if there are none.
