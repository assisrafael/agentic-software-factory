import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ideas-'));
process.env.FACTORY_CONTROL = root;
const ideas = await import('../src/ideas.ts');

test('a missing or empty ideas folder gives an empty list', () => {
  assert.deepEqual(ideas.listIdeas(root), []);
  fs.mkdirSync(path.join(root, 'ideas'));
  assert.deepEqual(ideas.listIdeas(root), []);
  assert.equal(ideas.readIdea(root, 'I00001'), null);
});

test('numbering continues from the highest number in use', () => {
  assert.equal(ideas.nextIdeaId(root), 'I00001');
  const a = ideas.createIdea(root, 'First idea!');
  assert.equal(a.id, 'I00001');
  assert.equal(a.file, 'I00001-first-idea.md');
  fs.writeFileSync(path.join(root, 'ideas', 'I00007-gap.md'), '# Gap\n');
  assert.equal(ideas.createIdea(root, 'Next').id, 'I00008');
});

test('reading gives id, title, status, promoted projects and sections', () => {
  const i = ideas.readIdea(root, 'I00001');
  assert.ok(i);
  assert.equal(i.title, 'First idea!');
  assert.equal(i.status, 'open');
  assert.deepEqual(i.promoted_to, []);
  assert.deepEqual(Object.keys(i.sections), [...ideas.IDEA_SECTIONS]);
  assert.equal(ideas.listIdeas(root).length, 3);
});

test('changing the status leaves the body byte for byte', () => {
  const p = path.join(root, 'ideas', 'I00001-first-idea.md');
  const body = '\n# First idea!\n\n## Summary\r\nsome  text \n\n## Analysis\nx\n\n\n';
  fs.writeFileSync(p, `---\nstatus: open\nextra: keep\npromoted_to: []\n---\n${body}`);
  const i = ideas.updateIdea(root, 'I00001', { status: 'promoted', promoted_to: ['P-0001', 'P-0002'] });
  assert.equal(i.status, 'promoted');
  assert.deepEqual(i.promoted_to, ['P-0001', 'P-0002']);
  const after = fs.readFileSync(p, 'utf8');
  assert.equal(after, `---\nstatus: promoted\nextra: keep\npromoted_to: [P-0001, P-0002]\n---\n${body}`);
  assert.throws(() => ideas.updateIdea(root, 'I00001', { status: 'bogus' as never }));
  assert.throws(() => ideas.updateIdea(root, 'I00099', { status: 'open' }));
});
