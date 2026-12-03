// What an agent may not do to the control folder, decided before the fact: the deny rules every `claude -p`
// run starts with (`--disallowedTools`). Rules are best effort: they stop the file tools (Edit, Write,
// NotebookEdit) and the Bash commands they name, not every way a shell can write a file. The task-file lock
// (lockTask in lib.ts) and the snapshot-and-revert backstop (restoreAgentEdits) cover what these rules cannot;
// docs/GUARDRAILS.md lists the three layers and the gaps.

import path from 'node:path';
import { ROLES } from '../journal.ts';
import { ROOT } from '../lib.ts';
import type { Role } from '../journal.ts';

/** Control-folder entries an agent never writes, relative to the factory folder. */
export const CONTROL_PATHS = ['projects', 'tasks', 'config.yml', '.dispatcher'];

// `//` marks an absolute path in a permission rule.
const abs = (p: string): string => `/${path.resolve(p)}`;

/**
 * The deny rules for an agent of `role` (null for a read-only scout, which has no CLI at all): writing under
 * the control folder, running the engine, and running the CLI of any other role.
 */
export function denyRules(control: string, role: Role | null): string[] {
  const rules: string[] = [];
  // Only Edit rules are valid for files: claude rejects Write(...) and NotebookEdit(...) deny rules ("only
  // Edit(path) rules are") and one Edit rule covers every file-editing tool (verified with claude -p).
  for (const p of CONTROL_PATHS) {
    const target = abs(path.join(control, p));
    rules.push(`Edit(${target})`, `Edit(${target}/**)`);
  }
  // Running the engine, not mentioning its files: `git add packages/sf/dist/dispatch.mjs` or `cat` stay allowed.
  rules.push('Bash(node *dispatch.mjs*)', `Bash(node ${path.resolve(ROOT)}/dist/*)`);
  for (const r of ROLES) if (r !== role) rules.push(`Bash(sf-${r}:*)`, `Bash(sf-${r} *)`);
  return rules;
}
