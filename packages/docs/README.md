# docs

The documentation site, built with [VitePress](https://vitepress.dev) and published with GitHub Pages by `.github/workflows/docs.yml` on every push to `main`. Private package, not part of the plugin.

The pages are not hand-written copies: `scripts/generate.mjs` builds them from the repo's root `README.md` (getting started), the rules in `packages/sf/README.md` (concepts), `packages/sf/commands/` (commands) and `packages/sf/config.example.yml` (config reference). Relative links in the copied README text are rewritten (`scripts/links.mjs`): to a generated page when one exists, otherwise to the file on `main` on GitHub. The generated files are gitignored. Only `index.md` and `.vitepress/` are written by hand.

## Run it

From the repo root, after `pnpm install`:

```sh
pnpm --filter docs dev       # generate the pages and serve them with live reload
pnpm --filter docs build     # generate and build the static site into .vitepress/dist
pnpm --filter docs preview   # serve the built site
```

`DOCS_BASE` overrides the site's base path (default `/agentic-software-factory/`).

`pnpm test` includes a check that every command and every config key appears on the generated pages.
