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
  'sf-auditor',
  'sf-gardener',
  'server',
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

// Record what dist/ was built from, so the dispatcher's self-update can tell by content (not mtime) whether
// the sources changed. Must match sourcesHash() in src/selfupdate.ts (a test checks it).
import crypto from 'node:crypto';
import fs from 'node:fs';
const walkTs = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) =>
      d.isDirectory() ? walkTs(path.join(dir, d.name)) : d.name.endsWith('.ts') ? [path.join(dir, d.name)] : [],
    );
const h = crypto.createHash('sha1');
for (const f of [
  ...walkTs(path.join(root, 'src')).filter((f) => !f.endsWith('.test.ts')),
  path.join(root, 'build.mjs'),
].sort()) {
  h.update(path.relative(root, f));
  h.update('\0');
  h.update(fs.readFileSync(f));
  h.update('\0');
}
fs.writeFileSync(path.join(root, 'dist', '.src-hash'), h.digest('hex') + '\n');
