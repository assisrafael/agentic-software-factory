---
status: todo
repo: /root/workspace
depends_on: [SF-0013]
touches: [packages/core/src/]
---

# Core: resolve a task's repo reference

## Goal
A `repo:` value is resolved to a local path in one tested place.

## Details
Add `resolveRepo(ref, workspaceRoot)` to core: a bare name is `<workspaceRoot>/.repos/<name>`, a GitHub URL (`https://github.com/<owner>/<name>`, optionally `.git`, or `git@github.com:...`) maps to `.repos/<name>`, an absolute path is used as is. It returns the path plus whether it exists and is a git repo, and an error message that says what to do (clone it, or fix the name) when it does not. It never clones. Unit tests for each form, trailing slashes and missing repos.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
