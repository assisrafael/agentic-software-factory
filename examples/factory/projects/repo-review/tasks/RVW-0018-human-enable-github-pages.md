---
status: done
assignee: human
check: curl -fsS -o /dev/null https://assisrafael.github.io/agentic-software-factory/
depends_on: []
updated: 2026-12-03 13:38
---

# Enable GitHub Pages so the Docs workflow can deploy

## Goal
The Docs workflow (`.github/workflows/docs.yml`) succeeds on pushes to `main` and the documentation site is online.

## Details
Every run of the Docs workflow since it was added (PR #50) fails in its `configure-pages` step with `Get Pages site failed ... Not Found`, because Pages is not enabled for the repository (`has_pages` is false). This is a repository setting the factory cannot change.

1. Open the repository on GitHub: Settings > Pages.
2. Under "Build and deployment", set **Source** to **GitHub Actions**.
3. Re-run the latest Docs run (Actions > Docs > the newest run > Re-run all jobs), or push any commit to `main`.
4. If the build job then fails for another reason (the docs build has never run), open the log and file a task for it; this task only covers the setting.

The check passes once `https://assisrafael.github.io/agentic-software-factory/` answers with success, which needs both the setting and one successful deploy. If you do not want a docs site, close this task with `/sf:task:done` and remove or restrict the workflow instead.

## Acceptance criteria
- Settings > Pages shows Source: GitHub Actions.
- The newest run of the Docs workflow on `main` is green, and the site URL above loads.

## Log

- 2026-12-03 13:38 check passed, done
