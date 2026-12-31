# @software-factory/core

The factory's core library: the code the engine and the commands share. It is **internal**: private, never published to a registry. `packages/sf/build.mjs` bundles it into the plugin's `dist/*.mjs`, so the installed plugin does not depend on it at runtime.

Sources are TypeScript in `src/` (ESM, imports end in `.ts`); `src/index.ts` is the single entry point.

## API overview

| Module | What it offers |
|---|---|
| `config/` | `DEFAULTS`, `EFFORTS`, `loadConfig` (reads `config.yml`, missing keys fall back to the defaults) and the small YAML scalar helpers (`parseScalar`, `splitList`, `stripComment`). Type `Config`. |
| `tasks/` | Task and project files: `parseFrontmatter`, `setFields`, `appendLog`, `fmtValue`, `ts`, and the lookups `listTasks`, `listProjects`, `readTask`, `findTask`, `resolveDep`, `depRefs`, `runnable`, `priorityOf`, `tasksDir`, `projectsDir`. Types `Task`, `Project`, `Frontmatter`, `Priority`, `ProjectStatus`. |
| `repos/` | `repoPathFor`, `resolveRepo`, `cloneRepo`, `cloneMissingRepos`: where a task's repo lives under `.repos/` and cloning it. |
| `locations/` | `locate`, `locateFactory`, `locatePluginRoot`, `locateWorkspace`: finds the factory folder (`$FACTORY_CONTROL`, the current folder, a sibling `factory-control/`, `examples/factory/`). |
| `format/` | `FORMAT_VERSION`, `readFormatVersion`, `formatProblem`: the factory folder's format version. |
| `migrate.ts` | Upgrades a factory folder to the current format (`/sf:factory:migrate`). |

## Tests

From the repo root: `pnpm test` runs `packages/core/test/` along with the other packages, and `pnpm typecheck` checks this package.
