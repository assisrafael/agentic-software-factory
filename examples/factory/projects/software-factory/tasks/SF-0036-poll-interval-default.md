---
status: todo
repo: /root/workspace
depends_on: [SF-0035]
touches: [packages/sf/config.example.yml, packages/sf/README.md, examples/factory/config.yml]
---

# Lower the default poll interval

## Goal
The default `dispatcher.poll_interval_minutes` is 1, and the docs explain what it still governs.

## Details
With agents waking the dispatcher (SF-0035), the poll interval only bounds how late a change made outside the dispatcher is noticed (a human edit, a new task file, a merge by hand). Change the default in `config.example.yml` and the engine's built-in defaults from 5 to 1, update the sample factory `config.yml` and the README's description of the setting. Keep the validation that rejects values below 1.

## Acceptance criteria
- The built-in default, `config.example.yml` and the sample `config.yml` all say 1.
- The README says what the interval governs after SF-0035.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
