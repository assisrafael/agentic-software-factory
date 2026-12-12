# Working in this repo

This repository is the workspace root: the `sf` plugin (`packages/sf/`), and the sample factory (`examples/factory/`). Its main checkout may be **shared with a dispatcher** that fast-forwards `main` after it merges PRs. People merge PRs on GitHub at any time. Treat `origin/main` as a moving target.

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
- **Integrate on a clean index, without a stash.** Commit first, then `git rebase origin/main` (or merge). Do not use `git pull --rebase --autostash` here: with a dispatcher writing files in the same checkout it can crash halfway and leave a stale `.git/index.lock`, a half-finished rebase and a corrupted index (`BUG: unpack-trees`).
- **If git errors on the index or a lock:** first check that no git process is running (scan `/proc`, there may be no `ps`), then remove only a stale `.git/index.lock`. A corrupted index is rebuilt with `rm .git/index && git reset -q`, which leaves the working files untouched.
- Ask before anything that rewrites published history or discards uncommitted work.

## Environment gotchas

- Known claude-box issue, to be fixed there (<https://github.com/assisrafael/claude-box/issues/9>): on its workspace mount `sed -i` and shell-written files can end up mode 600 and lose the executable bit. Until then, prefer the editor tools, `chmod 644` new files, and check `git diff --summary` for mode changes before committing.

## Building `dist/` (not committed)

`packages/*/dist/` is gitignored: CI builds it and the `release` branch ships it, so two PRs that change `src/` never conflict on `dist/` or `dist/.src-hash`. After `pnpm install`, run `pnpm build` once in a checkout to get a runnable `dist/` (it also writes the local `dist/.src-hash` stamp). The dispatcher rebuilds by itself after `main` moves: its self-update compares the sources with the local stamp, runs `pnpm build` and restarts. There are no git hooks.

## CI security checks

`.github/workflows/security.yml` has one `security` job with three named steps: gitleaks secret scan over the PR's commits, `pnpm audit --prod --audit-level high`, and GitHub's dependency review (pull requests only; skipped until the dependency graph is enabled and the repository variable `DEPENDENCY_GRAPH_ENABLED` is set to `true`, otherwise the action errors). Every action is pinned to a commit SHA. The job is not a required check yet: add `security` to the ruleset's required status checks to enforce it (see docs/GUARDRAILS.md gaps 7 and 8).

## CI code scanning (CodeQL)

CodeQL runs from three workflows, one per language, instead of GitHub's default setup (turn the default setup off in Settings > Code security, or a `CodeQL / dynamic` run keeps appearing). One workflow per language lets each have its own `paths:` filter, so a PR only waits for the scans of languages it changes (the Rust scan alone takes about 7 minutes). Each workflow also runs on push to `main` and weekly (Monday), unfiltered, so the code-scanning dashboard stays current for all three. Each uploads under its own `category` (`/language:<lang>`) and uses the default query suite.

| Workflow | Language | PR paths |
| --- | --- | --- |
| `codeql-js.yml` | `javascript-typescript` | `**/*.ts`, `**/*.tsx`, `**/*.js`, `**/*.mjs`, `**/package.json`, `pnpm-lock.yaml`, `**/tsconfig*.json` |
| `codeql-actions.yml` | `actions` | `.github/workflows/**`, `.github/actions/**` |
| `codeql-rust.yml` | `rust` | `**/*.rs`, `**/Cargo.toml`, `**/Cargo.lock` |

None is a required check, so a skipped scan never blocks a PR. Add a new extension to the matching `paths:` list when the repo starts using one.

## Factory conventions

- The rules, task format and commands are in `packages/sf/README.md` and `packages/sf/CLAUDE.md`.
- Run `/sf:` commands and the engine from the factory folder (`examples/factory/`) or with `$FACTORY_CONTROL` set.
- After changing engine code, restart the dispatcher (`/sf:dispatcher:restart`): it loads its code only at start.
- After the main checkout receives changes to `package.json` or `pnpm-lock.yaml` (a merged PR), run `pnpm install` there. The engine imports workspace packages such as `@software-factory/core`; until they are linked, the sidebar, `view.ts` and any engine command fail with `ERR_MODULE_NOT_FOUND`.
- Edit task files only at their factory path, never at the copy a builder's worktree holds.
- **One command runner (engine code; builders and reviewers of this repo).** Every external command the dispatcher runs (git, gh, setup commands, builds) is awaited through `run()` in `packages/sf/src/lib.ts`. Add no new call that runs a command and waits for it (`execFileSync`, `spawnSync` and the like) outside it: while such a call runs, the dispatcher cannot beat its heartbeat, see stop requests, notice agent completions or serve the sidebar. Blocking calls exist only for CLI-only commands (`src/cli-sync.ts`, `doctor.ts`). When you cannot use the runner, say why with `sf-builder log` and `sf-builder decision`. A reviewer treats a change that adds such a blocking call as a must-fix. This rule lives only here, so agents on other repos are not shown it.

## Human-only paths

What is enforced is `merge.protected_paths` (default `.github/**`, `.githooks/**`, `package.json`, `pnpm-lock.yaml`, `**/CODEOWNERS`, `.oxlintrc.json`, plus any `protected_paths:` of a project or task): the dispatcher never merges a PR that touches them, the owner reviews and merges it.

`.github/CODEOWNERS` also lists `packages/sf/src/`, `packages/core/src/` and `docs/`, but those are **not** in `merge.protected_paths`: under `merge: auto` the dispatcher may merge a reviewed PR that touches them. For them the accepted control is the agent reviewer plus the re-review forced by `merge.rereview_paths` (`packages/*/src/**`) when the base moves under a branch. Agents still do not decide changes there on their own: follow the task and have the reviewer check them.
