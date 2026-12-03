---
status: todo
repo: .
depends_on: [SFM-0005, SFM-0006, SFM-0007, SFM-0008]
touches: [packages/meta/src/commands/overview.ts, packages/meta/src/commands/hello.ts, packages/meta/test/, packages/meta/README.md, README.md]
---

# Overview command and documentation

## Goal
`node packages/meta/dist/overview.mjs [--json]` summarizes the four reports with their main figures, and the package is documented.

## Details
- The overview calls the four reports' computation functions (delivery, cost, quality, review) in-process and prints the headline figures of each, with every unavailable metric and its reason carried through. A failure in one area must not hide the others.
- Remove the placeholder `hello` command from SFM-0001 and its test.
- `packages/meta/README.md`: what the package is, how to run each command from the factory folder (`node packages/meta/dist/<command>.mjs`), flags (`--json`, `--factory`, `--window-days`), what each metric means and its source, the four quality link signals with their caveats, the read-only guarantee, and what is unavailable until the plugin records more (a later project can add it).
- A line in the root `README.md` pointing to the package.

## Acceptance criteria
- Tests check the overview on the fixtures (markdown and JSON) and that one failing area leaves the other three shown.
- `node packages/meta/dist/overview.mjs` runs against `examples/factory` without writing anything (`git status` unchanged afterwards).
- README and root README updated; `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.
