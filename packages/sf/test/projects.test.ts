import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-proj-'));
process.env.FACTORY_CONTROL = control;
const proj = await import('../src/projects.ts');
const lib = await import('../src/lib.ts');

const projectFile = (name: string) => path.join(control, 'projects', name, 'project.md');
const write = (name: string, id: string, status: string, body = '') => {
  fs.mkdirSync(path.join(control, 'projects', name, 'tasks'), { recursive: true });
  fs.writeFileSync(
    projectFile(name),
    `---\nid: ${id}\nstatus: ${status}\npriority: medium\n---\n\n# ${name}\n\n${body}`,
  );
};
const task = (name: string, id: string, n: number, status: string) =>
  fs.writeFileSync(
    path.join(control, 'projects', name, 'tasks', `${id}-000${n}-t.md`),
    `---\nstatus: ${status}\n---\n\n# t\n`,
  );
const statusOf = (name: string) => (fs.readFileSync(projectFile(name), 'utf8').match(/^status: (.*)$/m) || [])[1];

test('newProject creates an active project and validates its arguments', () => {
  assert.match(proj.newProject('alpha', 'ALP'), /^project alpha \(ALP\) created/);
  assert.equal(statusOf('alpha'), 'active');
  assert.match(proj.newProject('beta', 'BET', 'high', true), /^draft project beta/);
  assert.equal(statusOf('beta'), 'draft');
  assert.throws(() => proj.newProject('Bad Name', 'BAD'), /kebab-case/);
  assert.throws(() => proj.newProject('gamma', 'x'), /capital letters/);
  assert.throws(() => proj.newProject('gamma', 'GAM', 'urgent'), /priority is one of/);
  assert.throws(() => proj.newProject('gamma', 'ALP'), /exists already/);
});

test('pause and resume only apply to the right status', () => {
  write('pr', 'PR', 'active');
  assert.equal(proj.pauseProject('PR'), 'pr paused');
  assert.equal(statusOf('pr'), 'paused');
  assert.match(fs.readFileSync(projectFile('pr'), 'utf8'), /## History\n- .* status: paused/);
  assert.throws(() => proj.pauseProject('pr'), /only an active project can be paused/);
  assert.equal(proj.resumeProject('pr'), 'pr resumed');
  assert.equal(statusOf('pr'), 'active');
  assert.throws(() => proj.resumeProject('pr'), /only a paused project can be resumed/);
  assert.throws(() => proj.pauseProject('nope'), /no project "nope"/);
});

test('approve is refused with open questions or no real goal, and moves a draft to planning', () => {
  write('ap1', 'AP', 'draft', '## Goal\nShip it.\n\n## Open questions\n- [ ] which db?\n');
  assert.throws(() => proj.approveProject('AP'), /unchecked open questions/);
  write('ap1', 'AP', 'draft', '## Goal\nWhat should be true when this project is done.\n');
  assert.throws(() => proj.approveProject('AP'), /no real "## Goal"/);
  write('ap1', 'AP', 'draft', '## Goal\nShip it.\n\n## Open questions\n- [x] which db?\n');
  assert.match(proj.approveProject('AP'), /^ap1 approved/);
  assert.equal(statusOf('ap1'), 'planning');
  assert.throws(() => proj.approveProject('AP'), /already approved/);
  write('ap2', 'AQ', 'active', '## Goal\nShip it.\n');
  assert.throws(() => proj.approveProject('AQ'), /only a draft project/);
});

test('done and cancel are refused while a task is unfinished', () => {
  write('dc', 'DC', 'active');
  task('dc', 'DC', 1, 'done');
  task('dc', 'DC', 2, 'review');
  assert.throws(() => proj.doneProject('DC'), /cannot be done: 1 unfinished task\(s\): DC-0002-t \[review\]/);
  assert.throws(() => proj.cancelProject('DC'), /cannot be cancelled: 1 unfinished/);
  assert.equal(statusOf('dc'), 'active');
  task('dc', 'DC', 2, 'cancelled');
  assert.equal(proj.doneProject('DC'), 'dc done');
  assert.equal(statusOf('dc'), 'done');
  assert.throws(() => proj.cancelProject('DC'), /already done/);
});

test('a planning project cannot be closed; an empty one can be cancelled', () => {
  write('pl', 'PL', 'planning');
  assert.throws(() => proj.cancelProject('PL'), /being planned/);
  write('em', 'EM', 'active');
  assert.equal(proj.cancelProject('EM'), 'em cancelled');
});

test('cancelTask marks the task cancelled and refuses a finished one', async () => {
  write('ct', 'CT', 'active');
  task('ct', 'CT', 1, 'todo');
  assert.equal(await proj.cancelTask('CT-0001-t'), 'CT-0001-t cancelled');
  assert.match(fs.readFileSync(path.join(control, 'projects/ct/tasks/CT-0001-t.md'), 'utf8'), /^status: cancelled$/m);
  await assert.rejects(proj.cancelTask('CT-0001-t'), /already cancelled/);
  await assert.rejects(proj.cancelTask('missing'), /no task "missing"/);
});

test('listProjectsText counts tasks and reports problems', () => {
  write('ls', 'LS', 'active');
  task('ls', 'LS', 1, 'done');
  task('ls', 'LS', 2, 'todo');
  fs.writeFileSync(path.join(control, 'projects/ls/tasks/WRONG-0001-x.md'), '---\nstatus: todo\n---\n# x\n');
  const out = proj.listProjectsText();
  assert.match(out, /LS\s+ls\s+active\s+medium\s+3 tasks: 1 done, 0 in progress, 2 todo/);
  assert.match(out, /! WRONG-0001-x: a task of ls must be named LS-NNNN-<slug>/);
});

test('retryTask unblocks a task, resets counters on demand, refuses live agents; retryAll filters by reason', () => {
  write('rt', 'RT', 'active');
  const f = (n: number) => path.join(control, 'projects/rt/tasks', `RT-000${n}-t.md`);
  const mk = (n: number, reason: string, extra = '') =>
    fs.writeFileSync(
      f(n),
      `---\nstatus: blocked\nblocked_reason: ${reason}\nblocked_detail: why\nrework_round: 3\nci_round: 2\nconflict_round: 1\nmerge_attempts: 2\nretries: 4\nretry_after: x\n${extra}---\n\n# t\n`,
    );
  mk(1, 'rework_limit');
  mk(2, 'ci_limit');
  mk(3, 'rework_limit');
  assert.match(proj.retryTask('RT-0001-t'), /back to todo/);
  const t1 = fs.readFileSync(f(1), 'utf8');
  assert.match(t1, /^status: todo$/m);
  assert.match(t1, /^rework_round: 3$/m);
  assert.doesNotMatch(t1, /^retry_after: x/m);
  assert.doesNotMatch(t1, /^blocked_detail: \S/m);
  assert.match(t1, /retried by a person/);
  assert.throws(() => proj.retryTask('RT-0001-t'), /not blocked/);
  assert.match(proj.retryAll('rework_limit', { resetRounds: true }), /RT-0003-t back to todo/);
  const t3 = fs.readFileSync(f(3), 'utf8');
  assert.match(t3, /^rework_round: 0$/m);
  assert.match(t3, /^ci_round: 0$/m);
  for (const k of ['conflict_round', 'merge_attempts', 'retries']) assert.match(t3, new RegExp(`^${k}: 0$`, 'm'));
  assert.match(fs.readFileSync(f(2), 'utf8'), /^status: blocked$/m);
  assert.throws(() => proj.retryAll(undefined), /--reason/);
  fs.writeFileSync(f(4), '---\nstatus: blocked\nassignee: human\n---\n\n# t\n');
  assert.throws(() => proj.retryTask('RT-0004-t'), /human task/);
  // a live agent (this process) blocks the retry and leaves the file unchanged
  mk(5, 'rework_limit');
  const rec = lib.recordFile('builders', 'RT-0005-t');
  fs.mkdirSync(path.dirname(rec), { recursive: true });
  fs.writeFileSync(rec, JSON.stringify({ pid: process.pid }));
  const before = fs.readFileSync(f(5), 'utf8');
  try {
    assert.throws(() => proj.retryTask('RT-0005-t'), /live agent/);
  } finally {
    fs.rmSync(rec, { force: true });
  }
  assert.equal(fs.readFileSync(f(5), 'utf8'), before);
});

test('setTaskFields validates against the registry, refuses live agents, refreshes the snapshot', () => {
  write('ts', 'TS', 'active');
  const f = path.join(control, 'projects/ts/tasks/TS-0001-t.md');
  fs.writeFileSync(f, '---\nstatus: todo\nrework_round: 2\n---\n\n# t\n');
  assert.match(
    proj.setTaskFields('TS-0001-t', ['rework_round=0', 'touches=[a/b, c]', 'merge=manual']),
    /set rework_round, touches, merge/,
  );
  const t = fs.readFileSync(f, 'utf8');
  assert.match(t, /^rework_round: 0$/m);
  assert.match(t, /^touches: \[a\/b, c\]$/m);
  assert.match(t, /^merge: manual$/m);
  assert.match(t, /set by a person: rework_round, touches, merge/);
  assert.throws(() => proj.setTaskFields('TS-0001-t', ['nope=1']), /unknown task field/);
  assert.throws(() => proj.setTaskFields('TS-0001-t', ['rework_round=x']), /integer/);
  assert.throws(() => proj.setTaskFields('TS-0001-t', ['merge=sometimes']), /one of/);
  assert.throws(() => proj.setTaskFields('TS-0001-t', ['status=done']), /not set by hand/);
  assert.throws(() => proj.setTaskFields('TS-0001-t', ['rework_round']), /key=value/);
  // snapshot is refreshed when one exists
  fs.mkdirSync(lib.SNAPSHOTS, { recursive: true });
  const snap = path.join(lib.SNAPSHOTS, 'TS-0001-t.md');
  fs.writeFileSync(snap, 'stale');
  proj.setTaskFields('TS-0001-t', ['overlap=off']);
  assert.equal(fs.readFileSync(snap, 'utf8'), fs.readFileSync(f, 'utf8'));
  const rec = lib.recordFile('builders', 'TS-0001-t');
  fs.mkdirSync(path.dirname(rec), { recursive: true });
  fs.writeFileSync(rec, JSON.stringify({ pid: process.pid }));
  const before = fs.readFileSync(f, 'utf8');
  try {
    assert.throws(() => proj.setTaskFields('TS-0001-t', ['rework_round=1']), /live agent/);
  } finally {
    fs.rmSync(rec, { force: true });
  }
  assert.equal(fs.readFileSync(f, 'utf8'), before);
});

test('requeueReview clears a failed verdict only for a review task', () => {
  write('rv', 'RV', 'active');
  const f = (n: number) => path.join(control, 'projects/rv/tasks', `RV-000${n}-t.md`);
  fs.writeFileSync(f(1), '---\nstatus: review\nreview_verdict: failed\nreviewed_sha: abc\n---\n\n# t\n');
  assert.match(proj.requeueReview('RV-0001-t'), /re-queued/);
  const t = fs.readFileSync(f(1), 'utf8');
  assert.doesNotMatch(t, /^review_verdict: failed/m);
  assert.match(t, /^reviewed_sha:\s*$/m);
  assert.match(t, /review re-queued by a person/);
  assert.throws(() => proj.requeueReview('RV-0001-t'), /no failed review/);
  fs.writeFileSync(f(2), '---\nstatus: todo\nreview_verdict: failed\nreviewed_sha: abc\n---\n\n# t\n');
  assert.throws(() => proj.requeueReview('RV-0002-t'), /not review/);
  assert.match(fs.readFileSync(f(2), 'utf8'), /^review_verdict: failed$/m);
});
