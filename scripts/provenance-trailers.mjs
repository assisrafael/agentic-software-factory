// Commit-message trailer parsing shared by the CI check (check-provenance.mjs) and the dispatcher's safety net
// (packages/sf/src/agents/provenance.ts). Pure functions, no side effects, safe to bundle.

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

const TRAILER_LINE = /^[A-Za-z][A-Za-z0-9-]*:[ \t]*\S/;
const FACTORY_LINE = /^(Factory-[A-Za-z-]+|Co-Authored-By):/i;

/**
 * A commit message with all its trailers in one final block, so the CI rule (and git) reads them: trailer
 * paragraphs at the end that hold a `Factory-*` or `Co-Authored-By` line are merged into one block, and
 * `Factory-Task: <task>` is added when no block has it. The rest of the message is untouched.
 * Returns the message and whether it changed.
 */
export function normaliseTrailers(message, task) {
  const paragraphs = message.replace(/\s+$/, '').split(/\n\s*\n/);
  const lines = [];
  const isTrailers = (p) => p.split('\n').every((l) => TRAILER_LINE.test(l));
  // a trailing paragraph joins the block when all its lines are trailers and one is Factory-* or Co-Authored-By
  while (paragraphs.length > 1) {
    const p = paragraphs[paragraphs.length - 1];
    if (!isTrailers(p) || !p.split('\n').some((l) => FACTORY_LINE.test(l))) break;
    paragraphs.pop();
    lines.unshift(...p.split('\n'));
  }
  if (!lines.some((l) => /^Factory-Task:/i.test(l))) lines.unshift(`Factory-Task: ${task}`);
  const out = `${paragraphs.join('\n\n')}\n\n${lines.join('\n')}\n`;
  const same = out === message || out === message.replace(/\s+$/, '') + '\n';
  return { message: same ? message : out, changed: !same };
}
