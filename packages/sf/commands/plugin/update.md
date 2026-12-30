---
description: Replace the installed software factory plugin with the marketplace's current commit (pauses the dispatcher, waits for agents, reinstalls, restarts).
---

# Update the plugin

Run from the factory folder (the one with `config.yml` and `projects/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

`claude plugin update` does nothing while the version string stays the same, so this reinstalls the plugin instead. Do not run it while you depend on a builder that must not be interrupted: it waits for running agents to finish first.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs update-plugin --dry-run` and show the steps it prints.
2. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs update-plugin` (add `--wait <seconds>` to change the 300 s it waits for running agents). It refreshes the marketplace, and when the installed commit differs it pauses the dispatcher, waits until no agent runs, runs `claude plugin uninstall` and `claude plugin install`, checks the installed commit is the head of the branch the plugin is installed from (`release`), then restarts and resumes the dispatcher if it was running and not paused. A non-zero exit means it stopped: on an install failure the dispatcher is left paused, and the message says what to run.
3. Reply in two lines: its output, and that the dispatcher now runs the new code. Do not retry a failed run by hand.
