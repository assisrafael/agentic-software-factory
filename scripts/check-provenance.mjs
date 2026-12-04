// CI check (gap 10 of docs/GUARDRAILS.md): on a pull request from a `task/*` branch every
// non-merge commit carries `Factory-Task: <task name>` equal to the branch's task name.
// Usage: node scripts/check-provenance.mjs <head-branch> <base-sha> <head-sha>
// Other branches are not checked.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const PREFIX = 'task/';

/** The task name of a branch, or null when it is not a task branch. */
export const taskOfBranch = (branch) =>
  branch.startsWith(PREFIX) && branch.length > PREFIX.length ? branch.slice(PREFIX.length) : null;

/** The values of the `Factory-Task` trailers in a commit message (the last trailer block only). */
export function taskTrailers(message) {
  const paragraphs = message.replace(/\s+$/, '').split(/\n\s*\n/);
  const last = paragraphs.length > 1 ? paragraphs[paragraphs.length - 1] : '';
  return last
    .split('\n')
    .map((l) => /^Factory-Task:[ \t]*(.*?)[ \t]*$/i.exec(l))
    .filter(Boolean)
    .map((m) => m[1]);
}

/** Problems found in `commits` ([{sha, message}], non-merge) for the branch; [] when fine or not a task branch. */
export function checkCommits(branch, commits) {
  const task = taskOfBranch(branch);
  if (!task) return [];
  const problems = [];
  for (const { sha, message } of commits) {
    const found = taskTrailers(message);
    const short = sha.slice(0, 7);
    if (found.length === 0) problems.push(`${short}: missing trailer "Factory-Task: ${task}"`);
    else if (found.some((v) => v !== task))
      problems.push(`${short}: Factory-Task is "${found.join(', ')}", expected "${task}"`);
  }
  return problems;
}

function commitsBetween(base, head) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const shas = git('rev-list', '--no-merges', `${base}..${head}`).split('\n').filter(Boolean);
  return shas.map((sha) => ({ sha, message: git('log', '-1', '--format=%B', sha) }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [branch, base, head] = process.argv.slice(2);
  if (!branch || !base || !head) {
    console.error('usage: check-provenance.mjs <head-branch> <base-sha> <head-sha>');
    process.exit(2);
  }
  if (!taskOfBranch(branch)) {
    console.log(`${branch} is not a task branch: not checked`);
  } else {
    const problems = checkCommits(branch, commitsBetween(base, head));
    if (problems.length) {
      console.error(`Commits without the provenance trailer:\n${problems.map((p) => `  ${p}`).join('\n')}`);
      process.exit(1);
    }
    console.log(`every commit of ${branch} carries Factory-Task: ${taskOfBranch(branch)}`);
  }
}
