# Releasing

Builders never push tags or create releases: a human runs these steps. Example for `v0.1.0`; replace the version for later releases.

1. **Versions.** `version` is the same in `package.json`, `packages/*/package.json` and `packages/sf/.claude-plugin/plugin.json`. `pnpm test` checks this (`packages/sf/test/versions.test.ts`), and that `CHANGELOG.md` has a section for the version. To look by hand: `grep -rn '"version"' package.json packages/*/package.json packages/sf/.claude-plugin/plugin.json`.
2. **Changelog.** `CHANGELOG.md` has a section for the version; remove "(unreleased until tagged)" in a commit to main.
3. **CI is green** on `main` (`gh run list --branch main --limit 5`). The Docs workflow needs GitHub Pages enabled (Settings > Pages > Source: GitHub Actions) and must pass too.
4. **`pnpm build` leaves no diff:** from a clean, up-to-date `main` run `pnpm install && pnpm build:check`. Also run `pnpm typecheck && pnpm lint && pnpm test && pnpm smoke && pnpm run install-test`.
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
