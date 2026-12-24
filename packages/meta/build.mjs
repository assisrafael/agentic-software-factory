// Bundles every src/commands/*.ts into packages/meta/dist/<name>.mjs
// (platform node, ESM). Deterministic: no timestamps. Commands are discovered by listing the folder.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const commands = path.join(root, 'src', 'commands');
const names = fs
  .readdirSync(commands)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .map((f) => f.slice(0, -3))
  .sort();

fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
await build({
  entryPoints: names.map((n) => ({ in: path.join(commands, `${n}.ts`), out: n })),
  outdir: path.join(root, 'dist'),
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'none',
  logLevel: 'warning',
});
