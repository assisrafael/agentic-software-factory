// The factory format version: written by init to `<factory>/.factory-version`, checked by the engine.
import fs from 'node:fs';
import path from 'node:path';

/** The format version this engine writes and supports. */
export const FORMAT_VERSION = 1;
export const FORMAT_FILE = '.factory-version';

/** The version a factory folder declares; a missing or unreadable file is `0`, the pre-versioned layout. */
export function readFormatVersion(factory: string): number {
  try {
    const n = Number(fs.readFileSync(path.join(factory, FORMAT_FILE), 'utf8').trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** null when the factory's format is supported, else the refusal message. */
export function formatProblem(factory: string, supported: number = FORMAT_VERSION): string | null {
  const found = readFormatVersion(factory);
  if (found === supported) return null;
  return found < supported
    ? `factory format version ${found} is not supported (this plugin supports version ${supported}): run /sf:factory:migrate`
    : `factory format version ${found} is newer than this plugin supports (version ${supported}): update the plugin`;
}
