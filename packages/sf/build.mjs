// Bundles every entry point of the engine into packages/sf/dist/<name>.mjs
// (platform node, ESM, no runtime dependencies). Deterministic: no timestamps.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const entries = ['dispatch', 'view', 'watch', 'metrics'];
const agents = ['builder', 'reviewer', 'scout', 'resolver', 'planner'];
const tsAgents = new Set(['builder', 'reviewer', 'resolver']);

await build({
  entryPoints: [
    ...entries.map((n) => ({ in: path.join(root, 'src', `${n}.mjs`), out: n })),
    ...agents.map((n) => ({ in: path.join(root, 'src', 'agents', `${n}${tsAgents.has(n) ? '.ts' : '.mjs'}`), out: n })),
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
