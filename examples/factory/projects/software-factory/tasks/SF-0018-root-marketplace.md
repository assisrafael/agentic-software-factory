---
status: todo
repo: /root/workspace
depends_on: [SF-0017]
touches: [.claude-plugin/marketplace.json, README.md]
---

# Marketplace entry at the repo root

## Goal
`/plugin install sf --marketplace assisrafael/agentic-software-factory` finds the plugin from the repo root.

## Details
Add `.claude-plugin/marketplace.json` at the repo root with an entry `sf` whose source is `./packages/sf`, and nothing else reaching the install cache. Keep `packages/sf/.claude-plugin/` consistent (manifest version, description). Add the install line to the root README. Run `claude plugin validate` on both if available and record its output.

## Acceptance criteria
- `claude plugin validate .` passes (or the Log says the CLI is unavailable and the JSON was checked against the documented schema).
- The source path resolves to a folder with `.claude-plugin/plugin.json`.
