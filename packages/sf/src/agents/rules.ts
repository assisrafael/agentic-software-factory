// The rules every agent reads: the plugin's rules/common.md, its role's rules/<role>.md and CLAUDE.md (found via the plugin root,
// read-only: agents never write there) and, when the factory folder has one, its RULES.md.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, CONTROL } from '../lib.ts';

export const rulesFile = (control: string = CONTROL) => path.join(control, 'RULES.md');

/** The agent roles that have a rules file in `rules/`. */
export const RULE_ROLES = ['scout', 'builder', 'reviewer', 'resolver', 'planner', 'gardener'] as const;
export type RuleRole = (typeof RULE_ROLES)[number];

/** The audit lenses that have a rules file in `rules/lenses/`. */
export const AUDIT_LENSES = ['security', 'architecture', 'devops'] as const;

/** Why a lens cannot be audited, or null when it can. */
export function unknownLensReason(lens: string): string | null {
  if ((AUDIT_LENSES as readonly string[]).includes(lens)) return null;
  return `unknown audit lens "${lens}": the known lenses are ${AUDIT_LENSES.join(', ')}`;
}

/** Prompt lines for an auditor: the shared rules, the auditor's own and the task's lens. Throws on an unknown lens (report it, do not run). */
export function auditorRulesLines(lens: string, control: string = CONTROL, root: string = ROOT): string[] {
  const reason = unknownLensReason(lens);
  if (reason) throw new Error(reason);
  const lines = rulesLines('auditor', control, root);
  lines.splice(
    1,
    0,
    `This is a ${lens} audit: also read ${path.join(root, 'rules', 'lenses', `${lens}.md`)}, the checklist of what to look for.`,
  );
  return lines;
}

/** Prompt lines telling an agent which rules to read: the shared and the role's file (not the whole README). */
export function rulesLines(role: RuleRole | 'auditor', control: string = CONTROL, root: string = ROOT): string[] {
  const lines = [
    `Read ${path.join(root, 'rules', 'common.md')} (rules for every agent), ${path.join(root, 'rules', `${role}.md`)} (your role's rules) and ${path.join(root, 'CLAUDE.md')} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`,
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

/** Prompt line: the engine's worktree hook adds the trailers; the normaliser and CI stay the backstop. */
export function provenanceLine(kind: string, task: string, model?: string | null, effort?: string | null): string {
  const [t, a] = provenanceTrailers(kind, task, model, effort);
  return `Commit trailers are automatic: a hook in your worktree appends \`${t}\` and \`${a}\` (with any \`Co-Authored-By\` line you are asked to add) as the final block of every commit. Do not add them yourself, and do not use \`--no-verify\`.`;
}
