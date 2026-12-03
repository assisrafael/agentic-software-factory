---
description: Upgrade the factory folder to the current format (add missing config keys, write the version file); --dry-run only shows the changes.
---

# Migrate a factory

Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs migrate $ARGUMENTS` from the factory folder (or with `$FACTORY_CONTROL` set). With `--dry-run` it writes nothing and lists the planned changes. Without it, every file it changes is first copied to `.dispatcher/migrate-backup/<timestamp>/` and then rewritten, and each changed file is printed. A factory already at the current version reports that it is up to date. Do not use the `asf` plugin and do not write memories.

Reply with the command's output in a few lines. After a real run, suggest checking the changes (`git diff` if the folder is a git repo) and restarting the dispatcher with `/sf:dispatcher:restart` if it is running.
