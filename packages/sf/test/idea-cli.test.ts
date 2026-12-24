import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runIdea } from '../src/idea-cli.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-idea-cli-'));
const file = (n: string) => path.join(root, 'ideas', n);

test('add creates numbered ideas, list shows and filters them', () => {
  assert.match(runIdea(root, ['add', 'First', 'idea']), /^created I00001/);
  runIdea(root, ['add', 'Second']);
  const t = fs.readFileSync(file('I00001-first-idea.md'), 'utf8');
  assert.match(t, /status: open/);
  for (const s of ['Summary', 'Decisions', 'Leaning', 'Rejected', 'Open questions', 'Analysis'])
    assert.match(t, new RegExp(`## ${s}`));
  assert.match(runIdea(root, ['list']), /I00001 +open +First idea\nI00002/);
  runIdea(root, ['set', 'I00002', 'discussing']);
  assert.equal(runIdea(root, ['list', '--status', 'discussing']).split('\n').length, 1);
  assert.throws(() => runIdea(root, ['list', '--status', 'nope']), /not an idea status/);
  assert.match(runIdea(root, ['show', 'I00001']), /# First idea/);
});

test('park and drop need a reason; reopen clears it', () => {
  const p = file('I00001-first-idea.md');
  const before = fs.readFileSync(p, 'utf8');
  assert.throws(() => runIdea(root, ['park', 'I00001']), /reason/);
  assert.throws(() => runIdea(root, ['drop', 'I00001', '  ']), /reason/);
  assert.equal(fs.readFileSync(p, 'utf8'), before);
  runIdea(root, ['park', 'I00001', 'too', 'early']);
  let t = fs.readFileSync(p, 'utf8');
  assert.match(t, /status: parked/);
  assert.match(t, /## Summary\nStatus reason: too early\n/);
  runIdea(root, ['drop', 'I00001', 'not needed']);
  t = fs.readFileSync(p, 'utf8');
  assert.equal(t.match(/Status reason:/g)?.length, 1);
  assert.match(t, /status: dropped/);
  runIdea(root, ['reopen', 'I00001']);
  t = fs.readFileSync(p, 'utf8');
  assert.equal(t, before);
  assert.throws(() => runIdea(root, ['reopen', 'I00001']), /not parked or dropped/);
});

test('unknown ids and statuses fail clearly', () => {
  assert.throws(() => runIdea(root, ['show', 'I00099']), /no idea I00099/);
  assert.throws(() => runIdea(root, ['set', 'I00099', 'open']), /no idea/);
  assert.throws(() => runIdea(root, ['set', 'I00001', 'bogus']), /not an idea status/);
  assert.throws(() => runIdea(root, ['add']), /title/);
  assert.throws(() => runIdea(root, []), /usage/);
});

test('link promotes the idea and adds one backlink to the project plan', () => {
  const plan = path.join(root, 'projects', 'p1', 'project.md');
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  fs.writeFileSync(plan, '---\nstatus: draft\n---\n\n# Plan\n\n## Goal\nx\n');
  const idea = file('I00001-first-idea.md');
  const ideaBefore = fs.readFileSync(idea, 'utf8');
  assert.throws(() => runIdea(root, ['link', 'I00001', 'nope']), /no project/);
  assert.throws(() => runIdea(root, ['link', 'I09999', 'p1']), /no idea/);
  assert.equal(fs.readFileSync(idea, 'utf8'), ideaBefore);
  assert.equal(fs.readFileSync(plan, 'utf8'), '---\nstatus: draft\n---\n\n# Plan\n\n## Goal\nx\n');
  runIdea(root, ['link', 'I00001', 'p1']);
  runIdea(root, ['link', 'I00001', 'p1']);
  const t = fs.readFileSync(idea, 'utf8');
  assert.match(t, /status: promoted/);
  assert.match(t, /promoted_to: \[p1\]/);
  assert.equal(
    fs.readFileSync(plan, 'utf8'),
    '---\nstatus: draft\n---\n\n# Plan\n\nIdea: ideas/I00001-first-idea.md\n\n## Goal\nx\n',
  );
});
