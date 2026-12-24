// The gardener's first tool entries: for each kind of finding, the command to run and how to read its output (see
// gardener-tools.ts). A repo gets findings only of the kinds it lists; a repo with no `dead-code` entry gets none.
import { runTool, type Finding, type ToolSpec } from './gardener-tools.ts';

export type EntryKind = 'spelling' | 'unused-imports' | 'dead-code';

export const ENTRIES: Record<EntryKind, ToolSpec> = {
  // `typos --format brief` prints `path:line:col: `typo` -> `fix``; it exits 2 when it found something.
  spelling: {
    command: 'typos --format brief',
    okExitCodes: [0, 2],
    format: { kind: 'regex', pattern: '^(?<file>[^:\\s]+):(?<line>\\d+):\\d+: (?<message>.+)$' },
  },
  // oxlint's `unix` format prints `path:line:col: message [Severity/rule]`; it exits 1 when it found something.
  'unused-imports': {
    command: 'pnpm exec oxlint --format unix -A all -D no-unused-vars packages',
    okExitCodes: [0, 1],
    format: { kind: 'regex', pattern: '^(?<file>[^:\\s]+):(?<line>\\d+):\\d+: (?<message>.+)$' },
  },
  // knip's `compact` reporter prints `Unused <what> (n): path: name, name` and has no line numbers (line 0); on-demand
  // through pnpm dlx, so the repo needs no new dev dependency. It exits 1 when it found something.
  'dead-code': {
    command: 'pnpm dlx knip --reporter compact --no-progress',
    okExitCodes: [0, 1],
    format: {
      kind: 'regex',
      pattern: '^(?<message>Unused [^:(]+?)(?: \\(\\d+\\))?: (?<file>[^:\\s]+)(?:: (?<detail>.+))?$',
    },
  },
};

/** What the engine repo (and any repo that wants the same) runs. Kinds not listed here are never run. */
export const ENGINE_REPO_KINDS: EntryKind[] = ['spelling', 'unused-imports', 'dead-code'];

/** The entries a repo is configured with; unknown names are ignored, a kind that is not listed is not run. */
export function entriesFor(kinds: readonly string[]): [EntryKind, ToolSpec][] {
  return (Object.keys(ENTRIES) as EntryKind[]).filter((k) => kinds.includes(k)).map((k) => [k, ENTRIES[k]]);
}

/** Runs the repo's configured entries; one failing tool does not hide the findings of the others. */
export async function runEntries(
  repoDir: string,
  kinds: readonly string[],
): Promise<{ kind: EntryKind; findings: Finding[]; error?: string }[]> {
  const out = [];
  for (const [kind, spec] of entriesFor(kinds)) {
    const r = await runTool(repoDir, spec);
    out.push(r.ok ? { kind, findings: r.findings } : { kind, findings: [], error: r.error });
  }
  return out;
}
