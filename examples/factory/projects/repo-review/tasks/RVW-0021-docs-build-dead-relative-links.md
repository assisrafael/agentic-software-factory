---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/docs/scripts/generate.mjs, packages/docs/test/, packages/docs/README.md]
started: 2026-12-04 00:55
updated: 2026-12-04 01:07
branch: task/RVW-0021-docs-build-dead-relative-links
base_sha: 58bd2505b83d50c9171d77b4ced1c697276f454f
pr: https://github.com/assisrafael/agentic-software-factory/pull/103
ci_state: green
review_verdict: approved
reviewed_sha: 51492d0bc78f53aa5edf24809da93b5b19daa64a
---

# The docs build does not fail on relative links copied from the READMEs

## Goal
The Docs workflow is green again, and a relative link in a README that points outside the docs site cannot break it.

## Details
The Docs workflow has failed on every push to `main` since PR #93. The log of the newest run says:

`Found dead link ./packages/meta/README in file getting-started.md` (`[vitepress] 1 dead link(s) found`).

`packages/docs/scripts/generate.mjs` builds `getting-started.md` from the root `README.md`, which since PR #88 contains ``[`packages/meta`](packages/meta/README.md)``. In the site that relative link points at no page, so vitepress rejects it. The other generated pages copy README text the same way, so the same failure can come back with any new link.

- **Rewrite at generation time:** in `generate.mjs`, rewrite a relative markdown link in text copied from a README (not in code spans or fences) to a link that works on the site: a link to a generated page when one exists, otherwise the absolute URL of the file on `main` at `https://github.com/assisrafael/agentic-software-factory/blob/main/<path>`. Resolve the path relative to the README the text came from (the root one and `packages/sf/README.md` differ).
- **Leave alone:** absolute URLs, `#anchors` and `mailto:` links.
- **Do not** turn on `ignoreDeadLinks` in the vitepress config: real dead links must still fail the build.
- **Docs:** one line in `packages/docs/README.md` saying that relative README links are rewritten.
- `packages/docs/` is not a human-only path; do not touch `.github/` or `docs/`.

## Acceptance criteria
- A test in `packages/docs/test/` runs the link rewrite on sample text: a relative file link becomes the absolute `blob/main` URL, a link to a page that exists on the site becomes the site path, and absolute URLs, anchors and links inside code are unchanged.
- `pnpm --filter docs build` succeeds with the current root `README.md`, and a deliberately broken in-site link still fails it.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 00:55 dispatcher started builder in <worktree>
- 2026-12-04 00:58 assumption: Generated-page map: README.md→/getting-started, packages/sf/README.md→/concepts, config.example.yml→/config; dist/ unchanged (no build inputs touched).
- 2026-12-04 01:05 dispatcher started reviewer for 51492d0
- 2026-12-04 01:06 review approved (round 1), waiting for your merge
- 2026-12-04 01:07 PR https://github.com/assisrafael/agentic-software-factory/pull/103 labeled approved
- 2026-12-04 01:07 PR https://github.com/assisrafael/agentic-software-factory/pull/103 (approved) merged into main on GitHub
- 2026-12-04 01:07 done: PR merged by the dispatcher
- 2026-12-04 01:07 removed worktree <worktree>

## Result

Added packages/docs/scripts/links.mjs (rewriteLinks) used by generate.mjs: relative README links become site paths or blob/main URLs; code, anchors, mailto and absolute URLs untouched. Test in packages/docs/test/links.test.ts; README line added. docs build passes; a broken /nope link still fails it. lint, format, typecheck, test (430), smoke, build:check pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/103

## Review

### Round 1 (2026-12-04 01:06) - reviewer run 15c1f9b3

- **nit** `packages/docs/scripts/links.mjs:21` Fence detection only matches ``` at column 0 (no indented fences, no ~~~) and the inline-code regex does not handle double-backtick spans. Not an issue with the current READMEs; a link in such code would be rewritten.

- **info** Ran lint, format:check, typecheck, test (430 pass, incl. the 5 docs tests), smoke, build:check and pnpm --filter docs build: all pass. Generated getting-started.md now links packages/meta to the blob/main URL. No ignoreDeadLinks change, no dist/ change needed, no out-of-scope files.

**Verdict: approved** (51492d0)
