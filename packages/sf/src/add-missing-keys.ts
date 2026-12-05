// `migrate --add-missing-keys`: add the config keys config.yml lacks as commented defaults, with no version bump.
import fs from 'node:fs';
import path from 'node:path';
import { addMissingConfigKeys } from '@software-factory/core';

// Lines `# section:` and `#   key: v` that an earlier run wrote count as present, so a second run adds nothing.
const uncomment = (text: string): string =>
  text
    .split('\n')
    .map((l) => {
      const m = l.match(/^(\s*)#(\s{0,3})([A-Za-z0-9_]+:.*)$/);
      if (!m) return l;
      const indent = (m[1] as string).length ? (m[1] as string) : (m[2] as string).length > 1 ? '  ' : '';
      return indent + m[3];
    })
    .join('\n');

/** Keys of the defaults (`section.key`) that neither an active nor a commented-default line of `text` covers. */
export function missingConfigKeys(text: string): string[] {
  return addMissingConfigKeys(uncomment(text)).added;
}

/** `text` with the missing keys appended as commented defaults, plus the keys added. */
export function withMissingKeys(text: string): { text: string; added: string[] } {
  const added = missingConfigKeys(text);
  if (!added.length) return { text, added };
  // keep only the lines core adds to the uncommented probe; they are comments already
  const probe = uncomment(text);
  const out = addMissingConfigKeys(probe).text;
  const had = new Set(probe.split('\n'));
  const fresh = out.split('\n').filter((l) => !had.has(l) && l.trim() !== '');
  const body = fresh; // core's lines are comments already
  return { text: `${text.replace(/\n*$/, '\n')}\n${body.join('\n')}\n`, added };
}

export function addMissingKeys(control: string, dryRun: boolean): string[] {
  const file = path.join(control, 'config.yml');
  const before = fs.readFileSync(file, 'utf8');
  const r = withMissingKeys(before);
  if (!r.added.length) return ['config.yml has every key already'];
  if (!dryRun) fs.writeFileSync(file, r.text);
  return [`${dryRun ? 'would add' : 'added'} commented defaults to config.yml: ${r.added.join(', ')}`];
}

export function memTotalMb(): number | null {
  try {
    const m = fs.readFileSync('/proc/meminfo', 'utf8').match(/^MemTotal:\s+(\d+)\s+kB/m);
    return m ? Math.round(Number(m[1]) / 1024) : null;
  } catch {
    return null;
  }
}
