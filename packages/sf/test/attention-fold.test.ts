import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-fold-'));
process.env.FACTORY_CONTROL = control;
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
write('config.yml', 'dispatcher:\n  paused: false\n');
for (const id of ['AAA', 'BBB', 'CCC', 'DDD', 'EEE']) {
  write(`projects/${id}/project.md`, `---\nid: ${id}\nstatus: active\n---\n\n# ${id}\n`);
  write(`projects/${id}/tasks/${id}-0001-x.md`, '---\nstatus: done\n---\n\n# X\n');
}
write('projects/BLK/project.md', '---\nid: BLK\nstatus: active\n---\n\n# Blk\n');
write('projects/BLK/tasks/BLK-0001-x.md', '---\nstatus: blocked\nblocked_reason: boom\n---\n\n# X\n');

const { buildView } = await import('../src/view.ts');
const { writeFootprints, readFootprints, FOOTPRINTS_FILE } = await import('../src/overlap.ts');

test('project-complete entries fold into one line after the blocked item; the full list is in the data', () => {
  const a: string[] = buildView(Date.now()).attention;
  assert.match(a[0] as string, /BLK-0001-x blocked/);
  const folded = a.filter((l) => l.includes('ready to close'));
  assert.deepEqual(folded, ['5 projects ready to close: AAA, BBB, CCC, DDD, EEE']);
  assert.equal(a.filter((l) => l.includes('complete:')).length, 0);
  assert.equal(a.length, 2);
});

test('attention items carry the action each entry asks for and what opens it', () => {
  const items = buildView(Date.now()).attentionItems;
  assert.equal(items.length, 2);
  assert.deepEqual(
    items.map((i) => [i.action, i.kind, i.target]),
    [
      ['unblock', 'task', 'BLK-0001-x'],
      ['close', '', ''],
    ],
  );
});

test('footprints are read from the pass file, with no git calls', () => {
  assert.deepEqual(readFootprints(), []);
  writeFootprints([{ name: 'T-1', repo: '/nonexistent', files: ['a.ts'] }]);
  assert.ok(fs.existsSync(FOOTPRINTS_FILE));
  assert.deepEqual(readFootprints(), [{ name: 'T-1', repo: '/nonexistent', files: ['a.ts'] }]);
  buildView(Date.now()); // must not throw or shell out for the missing repo
});
