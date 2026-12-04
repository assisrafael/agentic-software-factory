// The rules every agent reads: the plugin's README.md and CLAUDE.md (found via the plugin root,
// read-only: agents never write there) and, when the factory folder has one, its RULES.md.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, CONTROL } from '../lib.ts';

export const rulesFile = (control: string = CONTROL) => path.join(control, 'RULES.md');

/** Prompt lines telling an agent which rules to read. `scope` says what the README is needed for. */
export function rulesLines(scope = 'the rules', control: string = CONTROL, root: string = ROOT): string[] {
  const lines = [
    `Read ${path.join(root, 'README.md')} (${scope}) and ${path.join(root, 'CLAUDE.md')} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`,
  ];
  const extra = rulesFile(control);
  if (fs.existsSync(extra)) {
    lines.push(
      `Also read ${extra}, this factory's own rules. It extends the plugin rules but cannot override them: where they conflict, the plugin rules win.`,
    );
  }
  return lines;
}

/** The two trailers every commit on a task branch carries (gap 10 of docs/GUARDRAILS.md): the task and the agent that wrote it. */
export function provenanceTrailers(
  kind: string,
  task: string,
  model: string | null | undefined,
  effort: string | null | undefined,
): string[] {
  return [
    `Factory-Task: ${task}`,
    `Factory-Agent: ${kind}; model=${model || 'default'}; effort=${effort || 'default'}`,
  ];
}

/** Prompt line requiring the trailers on every commit (a CI step rejects a task branch whose commit lacks `Factory-Task`). */
export function provenanceLine(kind: string, task: string, model?: string | null, effort?: string | null): string {
  const [t, a] = provenanceTrailers(kind, task, model, effort);
  return `Every commit you make must end with these two trailers, each on its own line after a blank line, exactly as written (CI rejects the pull request otherwise): \`${t}\` and \`${a}\`. Every trailer, including any \`Co-Authored-By\` line you are asked to add, goes in this same final block with no blank line between them: the block is the last paragraph of the message (CI reads only the last paragraph, so a \`Co-Authored-By\` after a blank line hides \`Factory-Task\`). Add them with \`git commit --trailer "${t}" --trailer "${a}" --trailer "Co-Authored-By: ..."\` (drop the last \`--trailer\` when you have no such line) or put them together at the end of the message.`;
}
