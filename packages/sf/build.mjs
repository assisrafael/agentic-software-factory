// Bundles every entry point of the engine into packages/sf/dist/<name>.mjs
// (platform node, ESM, no runtime dependencies). Deterministic: no timestamps.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const entries = { dispatch: 'mjs', view: 'mjs', watch: 'mjs', metrics: 'ts' };
const agents = ['builder', 'reviewer', 'scout', 'resolver', 'planner'];
const tsAgents = new Set(['scout', 'planner']); // converted to TypeScript

await build({
  entryPoints: [
    ...Object.entries(entries).map(([n, ext]) => ({ in: path.join(root, 'src', `${n}.${ext}`), out: n })),
    ...agents.map((n) => ({ in: path.join(root, 'src', 'agents', tsAgents.has(n) ? `${n}.ts` : `${n}.mjs`), out: n })),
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
