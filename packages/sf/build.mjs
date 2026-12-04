// Bundles every entry point of the engine into packages/sf/dist/<name>.mjs
// (platform node, ESM, no runtime dependencies). Deterministic: no timestamps.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const entries = [
  'dispatch',
  'view',
  'watch',
  'errorlog',
  'agent',
  'sf-builder',
  'sf-reviewer',
  'sf-resolver',
  'sf-planner',
]; // sf-<role> = one CLI per role over the same library; agent = the generic agent CLI (dist/agent.mjs <role> <verb>); role CLIs reuse src/agent-cli.ts
const agents = ['builder', 'reviewer', 'scout', 'resolver', 'planner'];

await build({
  entryPoints: [
    ...entries.map((n) => ({ in: path.join(root, 'src', `${n}.ts`), out: n })),
    { in: path.join(root, 'src', 'metrics-cli.ts'), out: 'metrics' }, // the metrics CLI; metrics.ts stays a library
    ...agents.map((n) => ({ in: path.join(root, 'src', 'agents', `${n}.ts`), out: n })),
  ],
  outdir: path.join(root, 'dist'),
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'none',
  logLevel: 'warning',
});
