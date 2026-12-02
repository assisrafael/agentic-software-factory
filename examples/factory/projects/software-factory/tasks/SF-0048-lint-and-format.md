---
status: todo
priority: high
repo: /root/workspace
touches: [package.json, pnpm-lock.yaml, biome.json]
---

# Lint and format tooling

## Goal
`pnpm lint` and `pnpm format:check` exist, pass on the current code and say what to fix when they fail.

## Details
Add Biome (one dev dependency, one `biome.json`) covering `packages/*/src`, `packages/*/test`, `packages/sf/hooks` and the build script; leave `dist/`, `node_modules` and the factory's task and project files out. Root scripts: `lint` (`biome lint`), `format` (`biome format --write`) and `format:check` (`biome format`). Choose rules that match the existing style so the first run needs few changes; apply the formatter once in this task and keep unrelated logic changes out. Document the three scripts in the contributor docs or `packages/sf/README.md`.

## Acceptance criteria
- `pnpm lint` and `pnpm format:check` exit 0 on the repo; each fails on a deliberately bad file (shown in the Result).
- `pnpm typecheck`, `pnpm test` and `pnpm build:check` still pass; the diff of existing files is formatting only.
