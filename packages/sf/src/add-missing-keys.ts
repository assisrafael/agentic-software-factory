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

/**
 * `text` with the missing keys appended as commented defaults, each group under its own `# section:` header
 * (so a later run, and doctor, read them back as section.key), plus the keys added.
 */
export function withMissingKeys(text: string): { text: string; added: string[] } {
  const added = missingConfigKeys(text);
  if (!added.length) return { text, added };
  const want = new Set(added);
  // core renders every default as `# section:` + `#   key: v`; keep the rows that are missing
  const block: string[] = [];
  let section = '';
  let header = '';
  for (const l of addMissingConfigKeys('').text.split('\n')) {
    const h = l.match(/^# ([A-Za-z0-9_]+):$/);
    if (h) {
      section = h[1] as string;
      header = l;
      continue;
    }
    const k = l.match(/^#\s+([A-Za-z0-9_]+):/);
    if (!k || !want.has(`${section}.${k[1]}`)) continue;
    if (header) block.push('', header);
    header = '';
    block.push(l);
  }
  return { text: `${text.replace(/\n*$/, '\n')}${block.join('\n')}\n`, added };
}

export function addMissingKeys(control: string, dryRun: boolean): string[] {
  const file = path.join(control, 'config.yml');
  const before = fs.readFileSync(file, 'utf8');
  const r = withMissingKeys(before);
  if (!r.added.length) return ['config.yml has every key already'];
  if (!dryRun) fs.writeFileSync(file, r.text);
  return [`${dryRun ? 'would add' : 'added'} commented defaults to config.yml: ${r.added.join(', ')}`];
}
