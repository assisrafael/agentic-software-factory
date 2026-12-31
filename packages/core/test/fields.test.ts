import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EVENT_SPECS, EVENT_TYPES, FIELDS, fieldSpec } from '../src/index.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { render, OUT } = await import(path.join(ROOT, 'scripts', 'gen-fields-doc.mjs'));

test('field names are unique and each has an owner and a description', () => {
  const names = FIELDS.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
  for (const f of FIELDS) {
    assert.ok(['human', 'dispatcher', 'agent'].includes(f.owner), f.name);
    assert.ok(f.description && f.writtenBy, f.name);
    if (f.type === 'enum') assert.ok(f.values?.length, `${f.name} is an enum without values`);
  }
  assert.equal(fieldSpec('ci_rerun_sha')?.owner, 'dispatcher');
  assert.equal(fieldSpec('nope'), undefined);
});

test('the fields named in the taxonomy gap are registered', () => {
  for (const n of [
    'retries',
    'retry_after',
    'review_retries',
    'scouted',
    'feedback_threads',
    'ci_state',
    'ci_round',
    'ci_rerun_sha',
    'conflict_round',
    'rework_reason',
  ])
    assert.ok(fieldSpec(n), n);
});

test('event types are listed', () => {
  assert.deepEqual(EVENT_TYPES, Object.keys(EVENT_SPECS));
  assert.ok(EVENT_TYPES.includes('sent_back'));
});

test('docs/FIELDS.md is up to date with the registry', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), render(), 'docs/FIELDS.md is stale: run node scripts/gen-fields-doc.mjs');
});
