import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type * as Lint from '../src/lint.ts';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lint-'));
process.env.FACTORY_CONTROL = control;
// after FACTORY_CONTROL: the locations are resolved at import
const { lint, hasErrors, didYouMean }: typeof Lint = await import('../src/lint.ts');
const project = (name: string, fm: string) => {
  fs.mkdirSync(path.join(control, 'projects', name, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(control, 'projects', name, 'project.md'), `---\n${fm}\n---\n\n# ${name}\n`);
};
const task = (proj: string, name: string, fm: string) =>
  fs.writeFileSync(path.join(control, 'projects', proj, 'tasks', `${name}.md`), `---\n${fm}\n---\n\n# t\n`);

project('good', 'id: GOOD\nstatus: active\npriority: medium');
task('good', 'GOOD-0001-ok', 'status: todo\ndepends_on: []');
task('good', 'GOOD-0009-imported', 'status: todo\nissue: https://github.com/acme/app/issues/12\nproject: good');
task('good', 'GOOD-0002-fine', 'status: todo\ndepends_on: [GOOD-0001]');

project('bad', 'id: BAD\nstatus: weird\npriority: urgent');
project('dupe', 'id: BAD\nstatus: active');
project('Not_Kebab', 'id: nokebab\nstatus: active');
task('bad', 'BAD-0001-a', 'status: nope\ndepends_on: [BAD-0002, BAD-0099]\nreview_verdict: maybe');
task('bad', 'BAD-0002-b', 'status: todo\ndepends_on: [BAD-0001]\npr: http://example.com/x\nassignee: human\nrepo: .');
task('bad', 'BAD-0003-c', 'status: todo\ndepends-on: [BAD-0001]\nmystery: 1');
task('bad', 'GOOD-0003-wrong-folder', 'status: todo');
task('bad', 'BAD-0001-twin', 'status: todo');
task('bad', 'BAD-0004-d', 'status: todo\nissue: http://example.com/1\nproject: nowhere');
task('bad', 'Badname', 'status: todo');

const findings = lint({ control });
const has = (level: string, where: string, re: RegExp) =>
  assert.ok(
    findings.some((f) => f.level === level && f.where === where && re.test(f.message)),
    `${level} ${where} ${re}\n${JSON.stringify(findings, null, 1)}`,
  );

test('errors', () => {
  assert.ok(hasErrors(findings));
  has('error', 'bad', /unknown|status "weird"/);
  has('error', 'bad', /priority "urgent"/);
  has('error', 'dupe', /id BAD is also used by bad/);
  has('error', 'Not_Kebab', /kebab-case/);
  has('error', 'Not_Kebab', /capital letters/);
  has('error', 'BAD-0001-a', /status "nope"/);
  has('error', 'BAD-0001-a', /review_verdict "maybe"/);
  has('error', 'BAD-0001-a', /"BAD-0099" names no task/);
  has('error', 'BAD-0001-a', /dependency cycle: BAD-0001-a -> BAD-0002-b -> BAD-0001-a/);
  has('error', 'BAD-0002-b', /pr "http:\/\/example.com\/x"/);
  has('error', 'BAD-0004-d', /issue "http:\/\/example.com\/1"/);
  has('error', 'BAD-0004-d', /project "nowhere" names no project/);
  assert.deepEqual(
    findings.filter((f) => f.where === 'GOOD-0009-imported' && f.level === 'error'),
    [],
  );
  has('error', 'BAD-0002-b', /human task has no repo/);
  has('error', 'GOOD-0003-wrong-folder', /wrong folder/);
  has('error', 'BAD-0001-twin', /task id BAD-0001 is also used by/);
  has('error', 'Badname', /task name must be BAD-NNNN/);
});

test('warnings', () => {
  has('warning', 'BAD-0003-c', /unknown field "depends-on" \(did you mean "depends_on"\?\)/);
  has('warning', 'BAD-0003-c', /unknown field "mystery"$/);
});

test('a clean project has no findings', () => {
  assert.equal(findings.filter((f) => ['GOOD-0001-ok', 'GOOD-0002-fine', 'good'].includes(f.where)).length, 0);
});

test('didYouMean', () => {
  assert.equal(didYouMean('depends-on', ['depends_on', 'status']), 'depends_on');
  assert.equal(didYouMean('statuss', ['status']), 'status');
  assert.equal(didYouMean('zzzzzz', ['status']), null);
});

test('a stale touches entry on a todo task is a warning', async () => {
  const { execFileSync } = await import('node:child_process');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lint-repo-'));
  const g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  fs.mkdirSync(path.join(repo, 'src'));
  fs.writeFileSync(path.join(repo, 'src', 'a.ts'), 'x');
  g('add', '.');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'i');
  project('stale', 'id: STL\nstatus: active');
  task('stale', 'STL-0001-x', `status: todo\nrepo: ${repo}\ntouches: [src/a.ts, src/, src/gone.mjs, "gone/**"]`);
  const f = lint({ control });
  const mine = f.filter((x) => x.where === 'STL-0001-x');
  assert.equal(mine.length, 1, JSON.stringify(mine));
  assert.match(mine[0]!.message, /"src\/gone.mjs" matches no file/);
});

test('audit tasks', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lint-root-'));
  fs.mkdirSync(path.join(root, 'rules', 'lenses'), { recursive: true });
  fs.writeFileSync(path.join(root, 'rules', 'lenses', 'security.md'), '# s\n');
  project('aud', 'id: AUD\nstatus: active');
  task('aud', 'AUD-0001-ok', 'status: todo\nrepo: .\naudit: security');
  task('aud', 'AUD-0002-norepo', 'status: todo\naudit: security');
  task('aud', 'AUD-0003-human', 'status: todo\nassignee: human\naudit: security');
  task('aud', 'AUD-0004-lens', 'status: todo\nrepo: .\naudit: perf');
  const f = lint({ control }, root).filter((x) => x.where.startsWith('AUD-'));
  const msgs = (w: string) => f.filter((x) => x.where === w).map((x) => x.message);
  assert.deepEqual(msgs('AUD-0001-ok'), []);
  assert.ok(msgs('AUD-0002-norepo').includes('an audit task needs a repo'));
  assert.ok(msgs('AUD-0003-human').includes('an audit task cannot be a human task'));
  assert.ok(msgs('AUD-0004-lens').some((m) => /lens "perf" has no rules file/.test(m)));
});

test('gardener records', () => {
  const dir = path.join(control, '.dispatcher', 'gardener');
  fs.mkdirSync(dir, { recursive: true });
  const rec = (name: string, fm: string) => fs.writeFileSync(path.join(dir, `${name}.md`), `---\n${fm}\n---\n\n# g\n`);
  rec('G00001-ok', 'status: todo\ncategory: docs\ndir_hash: abc123');
  rec('G00002-bad', 'status: nope\ndir_hash: ');
  rec('G2-short', 'status: todo\ncategory: docs\ndir_hash: x');
  const f = lint({ control });
  const at = (w: string) => f.filter((x) => x.where === w);
  assert.deepEqual(at('G00001-ok'), []);
  assert.ok(at('G00002-bad').some((x) => /status "nope"/.test(x.message)));
  assert.ok(at('G00002-bad').some((x) => /non-empty category/.test(x.message)));
  assert.ok(at('G00002-bad').some((x) => /non-empty dir_hash/.test(x.message)));
  assert.ok(at('G2-short').some((x) => /G<5 digits>/.test(x.message)));
});

test('lint flags unknown and invalid gardener keys, and stays quiet without the section', () => {
  const c = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lint-g-'));
  const run = () => lint({ control: c }).filter((f) => f.where === 'config.yml');
  assert.deepEqual(run(), []);
  fs.writeFileSync(path.join(c, 'config.yml'), 'workers:\n  model: sonnet\n');
  assert.deepEqual(run(), []);
  fs.writeFileSync(path.join(c, 'config.yml'), 'gardener:\n  max_files: 0\n  bogus: 1\n');
  const f = run();
  assert.equal(f.length, 2);
  assert.ok(f.every((x) => x.level === 'warning'));
  assert.match(f.map((x) => x.message).join('\n'), /max_files must be a whole number above zero/);
  assert.match(f.map((x) => x.message).join('\n'), /unknown key gardener.bogus/);
});

test('lint accepts the architecture and devops lenses of the plugin and refuses an unknown one', async () => {
  const { ROOT } = await import('../src/lib.ts');
  project('lens', 'id: LENS\nstatus: active');
  task('lens', 'LENS-0001-arch', 'status: todo\nrepo: .\naudit: architecture');
  task('lens', 'LENS-0002-ops', 'status: todo\nrepo: .\naudit: devops');
  task('lens', 'LENS-0003-nope', 'status: todo\nrepo: .\naudit: nonsense');
  const f = lint({ control }, ROOT).filter((x) => x.where.startsWith('LENS-'));
  const msgs = (w: string) => f.filter((x) => x.where === w).map((x) => x.message);
  assert.deepEqual(msgs('LENS-0001-arch'), []);
  assert.deepEqual(msgs('LENS-0002-ops'), []);
  assert.ok(msgs('LENS-0003-nope').some((m) => /lens "nonsense" has no rules file/.test(m)));
});

test('a Forgejo pull request link is accepted on a declared web address only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lint-forge-'));
  const { CONFIG_FILE } = await import('../src/lib.ts');
  const before = fs.existsSync(CONFIG_FILE) ? fs.readFileSync(CONFIG_FILE, 'utf8') : null;
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  const links = {
    ok: 'http://web.example:3000/o/r/pulls/3',
    host: 'http://other.example:3000/o/r/pulls/3',
    api: 'http://api.example:3000/o/r/pulls/3',
    form: 'http://web.example:3000/o/r/pull/3',
  };
  for (const [name, url] of Object.entries(links))
    fs.writeFileSync(path.join(dir, 'tasks', `${name}.md`), `---\nstatus: todo\npr: ${url}\n---\n\n# t\n`);
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, 'forge:\n  forgejo:\n    "http://api.example:3000": http://web.example:3000\n');
  try {
    const bad = lint({ control: dir }).filter((f) => /pull request URL/.test(f.message));
    assert.deepEqual(bad.map((f) => f.where).sort(), ['api', 'form', 'host']);
  } finally {
    if (before === null) fs.rmSync(CONFIG_FILE);
    else fs.writeFileSync(CONFIG_FILE, before);
  }
});
