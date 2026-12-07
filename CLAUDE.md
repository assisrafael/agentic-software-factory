# Working in this repo

This repository is the workspace root: the `sf` plugin (`packages/sf/`), the sample factory (`examples/factory/`) and the factory's own improvement project. Its main checkout is **shared with the dispatcher**, which rewrites tracked task files under `examples/factory/` and fast-forwards `main` after it merges PRs. People merge PRs on GitHub at any time. Treat `origin/main` as a moving target.

## Build through the factory, not directly

This repo is the factory improving itself, so changes to it go through its own task flow.

- **By default, do not build.** When asked to change, fix, add or remove anything in this repo (code, docs, rules, CI, config), do not edit files, create a branch or open a PR. Propose a task instead: a short title, the project it belongs in, the scope and the acceptance criteria, as `/sf:task:add` would draft it. Wait for approval, then create it (`/sf:task:add`, or `task add` with a draft) and let the dispatcher run it.
- **Build directly only when the user says so** ("do it yourself", "build it directly", or the same in other words). That covers the one request it was said for; the next request is back to the default. Having built something directly earlier in the session is not permission to do it again.
- **What needs no task:** read-only work (answering, investigating, reading logs and files), operating the factory (`/sf:` commands, starting, stopping or restarting the dispatcher, retrying or cancelling tasks, `migrate`, `doctor`), git housekeeping the user asks for (syncing the checkout, deleting merged branches and worktrees), and creating the tasks themselves.
- **When you do build directly:** work in a worktree from `origin/main`, never commit to `main`, open a PR and let the user merge it. For a stack of dependent PRs use `gh stack`, not hand-made branches (a squash-merge of the lower PR otherwise leaves the upper one in conflict). Run the checks the change touches before the PR, including the mod's own tests for `packages/sf/hooks/` (`claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types`; see the Sidebar mod tests step in `.github/workflows/ci.yml`).
- **Why:** a task gets a reviewer, CI and a record in the project; a direct build skips all three. The sidebar fixes of one session went in directly and shipped a broken render and an invalid command name before anyone ran the mod's tests.

## Keep knowledge in the repo

This repo must stay portable: everything an agent needs to work here lives in it.

- **Do not store repo-related knowledge outside the repo.** No auto-memory files (`~/.claude/projects/*/memory/`), user-level settings, notes in a home folder or any other machine-local place for anything tied to this repo: its rules, conventions, workflows, gotchas, project status, decisions or user preferences about how to work here. Put it in `CLAUDE.md` (rules and gotchas), the package READMEs (how things work), or the relevant `project.md` (decisions and plan).
- **If a memory tool or a skill asks you to save something that belongs to this repo,** write it into the repo instead, and say where.
- **A problem in a tool or repo outside this one** (for example claude-box) is reported as an issue in that repo, with a short pointer here only if a workaround is needed meanwhile.
- **What may stay machine-local:** installation state (`claude plugin marketplace add` and `install`), credentials and settings that are personal to one machine. Document how to set them up in the README instead of relying on them.

## Git rules for the main checkout

- **Fetch before you commit or push.** Run `git fetch origin` and look at `git log HEAD..origin/main`. If origin is ahead, say so before doing anything else.
- **Integrate on a clean index, without a stash.** Commit first, then `git rebase origin/main` (or merge). Do not use `git pull --rebase --autostash` here: with the dispatcher writing files in the same checkout it can crash halfway and leave a stale `.git/index.lock`, a half-finished rebase and a corrupted index (`BUG: unpack-trees`).
- **Dispatcher-owned files win locally.** If a rebase conflicts in `examples/factory/projects/*/tasks/*.md` or `project.md`, keep the local (control) version: the dispatcher reads only that copy. A task branch must never carry a changed copy of these files.
- **If git errors on the index or a lock:** first check that no git process is running (scan `/proc`, there may be no `ps`), then remove only a stale `.git/index.lock`. A corrupted index is rebuilt with `rm .git/index && git reset -q`, which leaves the working files untouched.
- Ask before anything that rewrites published history or discards uncommitted work.

## Environment gotchas

- Known claude-box issue, to be fixed there (https://github.com/assisrafael/claude-box/issues/9): on its workspace mount `sed -i` and shell-written files can end up mode 600 and lose the executable bit. Until then, prefer the editor tools, `chmod 644` new files, and check `git diff --summary` for mode changes before committing.
- Known claude-box issue, to be fixed there (https://github.com/assisrafael/claude-box/issues/10): pid 1 (claude-code) does not reap orphaned children, so zombie processes pile up (about 26 per minute while the dispatcher runs and restarts). Harmless for memory; restarting the container clears them.

## Git hooks (keep `dist/` current)

`pnpm install` points `core.hooksPath` at the tracked `.githooks/` (worktrees share it). A commit or a merge that touches a build input (`packages/*/src/**`, `packages/sf/build.mjs`, `package.json`, `pnpm-lock.yaml`, `packages/sf/dist/**`) runs `pnpm build` and adds `packages/sf/dist` to it, so `dist/` is never stale; other commits exit at once. A failing build aborts the commit or merge, and a missing `node_modules` triggers `pnpm install --frozen-lockfile` first. For a clean merge, `pre-merge-commit` rebuilds and `post-merge` folds the result into the merge commit. `git commit --no-verify` skips them; CI `build:check` and the required `checks` status remain the backstop.

## CI security checks

`.github/workflows/security.yml` has one `security` job with three named steps: gitleaks secret scan over the PR's commits, `pnpm audit --prod --audit-level high`, and GitHub's dependency review (pull requests only; skipped until the dependency graph is enabled and the repository variable `DEPENDENCY_GRAPH_ENABLED` is set to `true`, otherwise the action errors). Every action is pinned to a commit SHA. The job is not a required check yet: add `security` to the ruleset's required status checks to enforce it (see docs/GUARDRAILS.md gaps 7 and 8).

## Factory conventions

- The rules, task format and commands are in `packages/sf/README.md` and `packages/sf/CLAUDE.md`.
- Run `/sf:` commands and the engine from the factory folder (`examples/factory/`) or with `$FACTORY_CONTROL` set.
- After changing engine code, restart the dispatcher (`/sf:dispatcher:restart`): it loads its code only at start.
- After the main checkout receives changes to `package.json` or `pnpm-lock.yaml` (a merged PR), run `pnpm install` there. The engine imports workspace packages such as `@software-factory/core`; until they are linked, the sidebar, `view.ts` and any engine command fail with `ERR_MODULE_NOT_FOUND`.
- Edit task files only at their factory path, never at the copy a builder's worktree holds.

## Human-only paths

What is enforced is `merge.protected_paths` (default `.github/**`, `.githooks/**`, `package.json`, `pnpm-lock.yaml`, `**/CODEOWNERS`, `.oxlintrc.json`, plus any `protected_paths:` of a project or task): the dispatcher never merges a PR that touches them, the owner reviews and merges it.

`.github/CODEOWNERS` also lists `packages/sf/src/`, `packages/core/src/` and `docs/`, but those are **not** in `merge.protected_paths`: under `merge: auto` the dispatcher may merge a reviewed PR that touches them. For them the accepted control is the agent reviewer plus the re-review forced by `merge.rereview_paths` (`packages/*/src/**`) when the base moves under a branch. Agents still do not decide changes there on their own: follow the task and have the reviewer check them.
