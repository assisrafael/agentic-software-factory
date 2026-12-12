# Releasing

## The `release` branch

Users install the plugin from the `release` branch, not from `main`. The marketplace (`.claude-plugin/marketplace.json`) pins the `sf` plugin to it with a `git-subdir` source (`url` `https://github.com/assisrafael/agentic-software-factory.git`, the full URL: the `owner/repo` shorthand is not expanded for `git-subdir`, `path` `packages/sf`, `ref` `release`).

The `publish release branch` job in `.github/workflows/ci.yml` runs on every push to `main`, only after the `checks` job is green. It runs `pnpm build` and `pnpm run install-test`, then makes one orphan commit holding the sources and the built `dist/` and force-pushes it to `release`. Nothing is pushed before the build and the install test pass, so a failed job leaves `main` and the existing `release` unchanged. If `main` has moved on while the job ran, it skips the push and the newer run publishes. `dist/` is gitignored on `main` (the job force-adds it to the release commit), so PRs never carry build output. Never commit to `release` by hand: the next publish replaces it.

To install: `/plugin marketplace add assisrafael/agentic-software-factory`, then `/plugin install sf@software-factory`. The marketplace file itself is read from the repository's default branch.

The workflow file is a protected path: a person merges changes to it.

## Tagged releases

Builders never push tags or create releases: a human runs these steps. Example for `v0.1.0`; replace the version for later releases.

1. **Versions.** `version` is the same in `package.json`, `packages/*/package.json` and `packages/sf/.claude-plugin/plugin.json`. `pnpm test` checks this (`packages/sf/test/versions.test.ts`), and that `CHANGELOG.md` has a section for the version. To look by hand: `grep -rn '"version"' package.json packages/*/package.json packages/sf/.claude-plugin/plugin.json`.
2. **Changelog.** `CHANGELOG.md` has a section for the version; remove "(unreleased until tagged)" in a commit to main.
3. **CI is green** on `main` (`gh run list --branch main --limit 5`). The Docs workflow needs GitHub Pages enabled (Settings > Pages > Source: GitHub Actions) and must pass too.
4. **Builds:** from a clean, up-to-date `main` run `pnpm install && pnpm build`, then `pnpm typecheck && pnpm lint && pnpm test && pnpm smoke && pnpm run install-test`.
5. **Tag** the merge commit and push the tag:

   ```sh
   git fetch origin && git switch --detach origin/main
   git tag -a v0.1.0 -m "v0.1.0"
   git push origin v0.1.0
   ```

6. **GitHub release** with the changelog section as notes:

   ```sh
   gh release create v0.1.0 --title "v0.1.0" --notes-file <(sed -n '/^## 0.1.0/,/^## /{/^## /!p}' CHANGELOG.md)
   ```

7. **Verify** from an empty workspace: `/plugin marketplace add assisrafael/agentic-software-factory`, `/plugin install sf@software-factory`, `/sf:factory:init`.
