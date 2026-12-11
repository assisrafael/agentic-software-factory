// Runs `node --test` with TMPDIR pointing at a per-run directory that is always removed,
// so tests that leak their own temp dirs cannot fill /tmp. Usage: node scripts/test.mjs [files or globs...]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_GLOBS = ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts'];
const globs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_GLOBS;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-testrun-'));
const cleanup = () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });

let child;
let signalled = null;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    signalled = sig;
    if (child && child.exitCode === null && child.signalCode === null) child.kill(sig);
    else {
      cleanup();
      process.exit(128 + os.constants.signals[sig]);
    }
  });
}

let code = 1;
try {
  code = await new Promise((resolve) => {
    child = spawn(process.execPath, ['--test', ...globs], {
      stdio: 'inherit',
      env: { ...process.env, TMPDIR: dir },
    });
    child.on('error', () => resolve(1));
    child.on('close', (c, s) => resolve(c ?? 128 + (os.constants.signals[s] ?? 0)));
  });
} finally {
  cleanup();
}
process.exit(signalled ? 128 + os.constants.signals[signalled] : code);
