// Every field the engine writes with setFields (or a `{ set: ... }` task op) is in the core registry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELD_NAMES } from '@software-factory/core';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
  });

/** The text of the balanced `{...}` starting at `open`. */
function block(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

/** Keys of an object literal, nested literals (spreads of conditionals) included. */
const keys = (lit: string): string[] =>
  [...lit.matchAll(/[{,]\s*([A-Za-z_]\w*)\s*(?::|(?=[,}]))/g)].map((m) => m[1] as string);

/** Field names written in one source text: `setFields(x, {..})`, `{ set: {..} }`, `fields.name =` of a `fields` object. */
export function writtenFields(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\bsetFields\(\s*[^,()]+,\s*(\{)/g))
    out.push(...keys(block(text, (m.index as number) + m[0].length - 1)));
  for (const m of text.matchAll(/\{\s*set:\s*(\{)/g))
    out.push(...keys(block(text, (m.index as number) + m[0].length - 1)));
  for (const m of text.matchAll(/\bfields\.([A-Za-z_]\w*)\s*=[^=]/g)) out.push(m[1] as string);
  for (const m of text.matchAll(/const fields\b[^=]*=\s*(\{)/g))
    out.push(...keys(block(text, (m.index as number) + m[0].length - 1)));
  return out;
}

test('the scanner finds fields in the shapes the engine uses', () => {
  const sample = `
    setFields(t.file, { status: 'todo', retries: n, updated: ts() });
    setFields(p.file, p.fm.change ? { status: 'paused', change: '' } : { status: 'paused' });
    updateTask(f, [{ set: { change: 'planning' } }, { history: 'x' }]);
    setFields(t.file, { ...(a ? { review_retries: r } : {}), touches, updated: ts() });
    const fields: Record<string, string> = { status: 'doing', ...(x ? { resume: '' } : {}) };
    fields.branch = b;
  `;
  const got = new Set(writtenFields(sample));
  for (const k of ['status', 'retries', 'updated', 'change', 'review_retries', 'touches', 'resume', 'branch'])
    assert.ok(got.has(k), k);
});

test('every field written by setFields is in the registry', () => {
  const unknown = new Map<string, string[]>();
  let seen = 0;
  for (const f of files(SRC)) {
    for (const name of writtenFields(fs.readFileSync(f, 'utf8'))) {
      seen++;
      if (!FIELD_NAMES.has(name)) unknown.set(name, [...(unknown.get(name) ?? []), path.relative(SRC, f)]);
    }
  }
  assert.ok(seen > 50, `the scan found only ${seen} field writes; did the call shapes change?`);
  assert.deepEqual(
    Object.fromEntries(unknown),
    {},
    'fields written but missing from FIELDS (packages/core/src/tasks/fields.ts)',
  );
});
