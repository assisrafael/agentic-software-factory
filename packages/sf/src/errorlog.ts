// Error log for the factory's viewers (the terminal watcher and the sidebar). Self-contained on purpose:
// it must work when the engine itself cannot load (for example a missing workspace package), so it
// imports nothing from lib.mjs. Entries go to <factory folder>/.dispatcher/<name>.log.
//
//   node dist/errorlog.mjs <name> <text>     append one entry (used by the sidebar, which cannot write files)
//
// A log over 200 KB is moved to <name>.log.1 (replacing the older one), so it never grows without limit.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 200 * 1024;

// The factory folder as lib.mjs finds it ($FACTORY_CONTROL, the current folder if it is one, the monorepo's sample factory),
// else the temp folder, so an error is never lost for want of a place to put it.
function controlDir(): string {
  const has = (d: string) => fs.existsSync(path.join(d, 'config.yml')) && fs.existsSync(path.join(d, 'projects'));
  if (process.env.FACTORY_CONTROL) return path.resolve(process.env.FACTORY_CONTROL);
  if (has(process.cwd())) return process.cwd();
  const sample = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'examples', 'factory');
  return has(sample) ? sample : os.tmpdir();
}

// The line of an error worth showing: the `Error [CODE]: message` line of a Node stack, else the first line.
export function errorHeadline(err: any): string {
  const text = String(err && err.stack ? `${err.name}: ${err.message}\n${err.stack}` : (err ?? ''));
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const hit = lines.find((l) => /^(\w*Error)\b.*[:\[]/.test(l) || /\bERR_[A-Z_]+\b/.test(l));
  return (hit ?? lines[0] ?? 'unknown error').slice(0, 300);
}

// Append an entry to <name>.log; returns the file written, or '' if even that failed.
export function logError(name: string, err: any): string {
  try {
    const dir = path.join(controlDir(), '.dispatcher');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${name}.log`);
    try {
      if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
    } catch {
      /* no log yet */
    }
    const body = String(err && err.stack ? err.stack : (err ?? ''))
      .replace(/\s+$/, '')
      .slice(0, 20000);
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${errorHeadline(err)}\n${body}\n\n`);
    return file;
  } catch {
    return '';
  }
}

// CLI: node errorlog <name> <text...>
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || !rest.length) {
    console.error('usage: errorlog.mjs <name> <text>');
    process.exit(2);
  }
  console.log(logError(name, rest.join(' ')));
}
