---
description: ‹idea id› [what to record] — Update an idea's sections in place from the conversation, without asking for confirmation.
argument-hint: <idea id> [what to record]
---

# Note on an idea

Run from the factory folder (the one with `config.yml` and `ideas/`), else set `$FACTORY_CONTROL`. Do not use the `asf` plugin and do not write memories.

Input (`$ARGUMENTS`): an idea id (e.g. `I00001`) and optionally what to record. If no id is given, run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea list` and pick the one the conversation is about, or ask which when unclear.

1. Run `node ${CLAUDE_PLUGIN_ROOT}/dist/dispatch.mjs idea show <id>` to read the idea.
2. Edit the idea file's body directly, **in place**: change existing entries rather than appending a log, and leave the front matter and the `Status reason:` line alone (status changes go through the park, drop and reopen skills). Use what `$ARGUMENTS` says and what the conversation has established. Rules per section:
   - **Summary:** keep it current, a few sentences.
   - **Decisions:** only what the user stated or agreed to, each with its reason. Never put your own suggestions here. When a decision is reversed, edit it away (remove or rewrite it); do not keep the old one.
   - **Leaning:** suggestions and tentative directions, including yours, that the user has not yet agreed to. Move an item to Decisions once the user agrees.
   - **Rejected:** only what explains the current shape of the idea (an option that was considered and why it was left out). Remove entries that no longer explain anything.
   - **Open questions:** add new ones, remove those that are answered (the answer goes to Decisions if agreed).
   - **Analysis:** supporting findings and context; keep it tidy.
3. **Write without asking for confirmation.** End with one line saying what changed (for example "I00001: added decision X (because Y), moved Z to Rejected"), so a wrong entry can be corrected at once.
