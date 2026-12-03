// What an agent may not do to the control folder, decided before the fact: the deny rules every `claude -p`
// run starts with (`--disallowedTools`). Rules are best effort: they stop the file tools (Edit, Write,
// NotebookEdit) and the Bash commands they name, not every way a shell can write a file. The task-file lock
// (lockTask in lib.ts) and the snapshot-and-revert backstop (restoreAgentEdits) cover what these rules cannot;
// docs/GUARDRAILS.md lists the three layers and the gaps.

import path from 'node:path';
import { ROLES } from '../journal.ts';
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
  const tools = ['Edit', 'Write', 'NotebookEdit'];
  for (const p of CONTROL_PATHS) {
    const target = abs(path.join(control, p));
    for (const t of tools) rules.push(`${t}(${target})`, `${t}(${target}/**)`);
  }
  rules.push('Bash(*dispatch.mjs*)', 'Bash(*/dist/*.mjs*)');
  for (const r of ROLES) if (r !== role) rules.push(`Bash(sf-${r}:*)`, `Bash(sf-${r} *)`);
  return rules;
}
