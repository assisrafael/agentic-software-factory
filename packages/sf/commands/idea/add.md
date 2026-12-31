---
description: ‹a few words› — Create a software factory idea from a few words and write its first summary.
argument-hint: <a few words>
---

# Add an idea

Run from the factory folder (the one with `config.yml` and `ideas/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input: a few words naming the idea, given as `$ARGUMENTS`. If none is given, ask for them.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea add <title>` (the title is the words, shortened to a clear title if long). It prints the new id and file path.
2. Open that file and write the first summary under `## Summary` (one to three sentences, from the words and the conversation). Edit the body directly; leave the other sections empty and do not touch the front matter.
3. Reply in one line: the new id, the title and the summary you wrote.
