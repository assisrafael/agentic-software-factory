# docs

The documentation site, built with [VitePress](https://vitepress.dev) and published with GitHub Pages by `.github/workflows/docs.yml` on every push to `main`. Private package, not part of the plugin.

The pages are not hand-written copies: `scripts/generate.mjs` builds them from the repo's root `README.md` (getting started), the rules in `packages/sf/README.md` (rules reference under Concepts), `packages/sf/commands/` (commands) and `packages/sf/config.example.yml` (config reference). Relative links in the copied README text are rewritten (`scripts/links.mjs`): to a generated page when one exists, otherwise to the file on `main` on GitHub. The generated files are gitignored. Only `index.md`, `tutorial.md`, `guides/`, `concepts/index.md` and `.vitepress/` are written by hand.

## Layout

The navigation is Tutorial, How-to guides, Concepts and Reference (Commands, Config). Landing is `index.md`. `guides/index.md` is a placeholder for a later task. The generated rules page is `concepts/rules.md`; the old Getting started page stays at `/getting-started`, linked from the Tutorial sidebar group. Each `guides/*.md` page (except `index.md`) is added to the How-to guides sidebar automatically, titled by its first heading.

## Run it

From the repo root, after `pnpm install`:

```sh
pnpm --filter docs dev       # generate the pages and serve them with live reload
pnpm --filter docs build     # generate and build the static site into .vitepress/dist
pnpm --filter docs preview   # serve the built site
```

`DOCS_BASE` overrides the site's base path (default `/agentic-software-factory/`).

## Command output snippets

Pages can show real command output. `scripts/capture.mjs` runs the built engine's read-only commands (`status`, `lint`, `doctor`, `dry-run`, `graph`) against a copy of `examples/factory/` in a throwaway directory and saves the output under `snippets/`, one `.txt` file per command. Output from a live control repo is never used. Paths, home folders, user names, timestamps and process ids are replaced by placeholders, so two runs in a row write identical files.

To refresh them after the plugin changes, from the repo root:

```sh
pnpm build                   # the script runs packages/sf/dist
pnpm --filter docs capture   # rewrite packages/docs/snippets/*.txt
git diff packages/docs/snippets   # review: no home path, user name or timestamp
```

Commit the changed snippets. Include one in a page with a VitePress snippet import, for example `<<< @/snippets/status.txt` (add a language after the path to colour it). The capture is not part of `pnpm build` and needs no dependency.

`pnpm test` includes a check that every command and every config key appears on the generated pages.

## CI checks

`.github/workflows/docs.yml` runs these checks on pull requests. None of them is a required status: the required check is `checks` from `ci.yml`. Run each one locally from the repo root after `pnpm install`.

| Check | What it covers | Run it locally |
|---|---|---|
| Docs build | The site builds from the generated pages (job `build-pr`, build only, nothing is uploaded or deployed). | `pnpm --filter docs build` |
| Internal link check | Every internal link and anchor in the built site resolves. External links (`http://`, `https://`) are not checked. | `pnpm --filter docs check-links .vitepress/dist` (after the build) |
| Deploy retry | On pushes to `main`, the `deploy` job retries the Pages deployment once after a transient failure. It does not run on pull requests. | No local command; read the `deploy` job in `docs.yml`. |
| Markdown lint | Style of every Markdown file in the repo, with `.markdownlint-cli2.jsonc` (job `lint`). | `pnpm lint:md` |
| Spell check | Spelling in the repo, with `_typos.toml` (job `lint`, the `typos` action). Add a deliberate word to `extend-words` there. | `typos` (install it with `cargo install typos-cli` or from the [typos releases](https://github.com/crate-ci/typos/releases)) |

Every action in every workflow is pinned to a full commit SHA. The `Actions are pinned to a commit SHA` step in `ci.yml` enforces it.
