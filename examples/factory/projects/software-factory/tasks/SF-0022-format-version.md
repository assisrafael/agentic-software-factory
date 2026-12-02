---
status: todo
repo: /root/workspace
depends_on: [SF-0020]
touches: [packages/core/src/, packages/sf/src/dispatch.ts]
---

# Factory format version and refusal on unsupported formats

## Goal
The engine knows which format versions it supports and refuses to run on others.

## Details
Core reads the format version written by init (a factory without one is version `0`, the pre-versioned layout). The dispatcher and `view` refuse to run on a version they do not support, with a message that names the found version, the supported one and says to run `/sf:factory:migrate` (or update the plugin if the factory is newer). `status` stays usable. Tests for older, current and newer versions.

## Acceptance criteria
- A factory with version `99` makes `dispatch.mjs run` exit non-zero with the message.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
