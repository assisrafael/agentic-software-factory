// The gardener's scan: picks the first due directory (alphabetical), runs the configured tools there and returns what
// they found. A directory with more files than the cap is handled one subset at a time (alphabetical, remembering the
// last file done in the state's position); its hash is only recorded once the last subset is done.
import path from 'node:path';
import { run } from './lib.ts';
import { runTool, type Finding, type ToolSpec } from './gardener-tools.ts';
import { isDue, treeHash, type GardenerState } from './gardener-state.ts';

export interface ScanTool {
  name: string;
  spec: ToolSpec;
  /** A dependency tool reports on manifests: its findings are kept whatever the subset and belong to the directory it reports. */
  dependency?: boolean;
}

export interface ScanFinding extends Finding {
  /** The directory the finding belongs to: the folder of the reported file. */
  directory: string;
  tool: string;
}

export type ScanResult =
  | { kind: 'rest'; state: GardenerState }
  /** The directory was handled and nothing needs fixing. */
  | { kind: 'clean'; directory: string; state: GardenerState; errors: string[] }
  | {
      kind: 'findings';
      directory: string;
      findings: ScanFinding[];
      /** True when more subsets of the directory remain for later runs. */
      partial: boolean;
      state: GardenerState;
      errors: string[];
    };

export interface ScanInput {
  repoDir: string;
  /** Candidate directories (repo-relative; "." is the root). Sorted here. */
  directories: string[];
  state: GardenerState;
  tools: ScanTool[];
  /** Size cap: the most files handled in one run of a directory. */
  maxFiles: number;
  /** Test seams. */
  hashOf?: (directory: string) => Promise<string | null>;
  filesOf?: (directory: string) => Promise<string[]>;
  runToolFn?: typeof runTool;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Tracked files directly in or under a directory, sorted. */
export async function listFiles(repoDir: string, directory: string): Promise<string[]> {
  const out = await run('git', ['ls-files', '-z', '--', directory === '.' ? '.' : directory], { cwd: repoDir });
  return out.split('\0').filter(Boolean).sort(cmp);
}

const dirOf = (file: string) => {
  const d = path.posix.dirname(file.replace(/\\/g, '/'));
  return d === '' ? '.' : d;
};

export async function scanNext(input: ScanInput): Promise<ScanResult> {
  const { repoDir, state, tools, maxFiles } = input;
  const hashOf = input.hashOf ?? ((d: string) => treeHash(repoDir, d));
  const filesOf = input.filesOf ?? ((d: string) => listFiles(repoDir, d));
  const runIt = input.runToolFn ?? runTool;
  const dirs = [...new Set(input.directories)].sort(cmp);

  // Pick the first due directory. A directory with a saved position is due until its last subset is done.
  let directory: string | null = null;
  let hash: string | null = null;
  for (const d of dirs) {
    const h = await hashOf(d);
    if (state.position?.dir === d || isDue(state, d, h)) {
      directory = d;
      hash = h;
      break;
    }
  }
  if (directory === null) return { kind: 'rest', state };

  const all = await filesOf(directory);
  const cursor = state.position?.dir === directory ? state.position.cursor : null;
  const remaining = cursor === null ? all : all.filter((f) => f > cursor);
  const cap = Math.max(1, Math.floor(maxFiles));
  const subset = remaining.slice(0, cap);
  const partial = remaining.length > cap;
  const inSubset = new Set(subset);

  const findings: ScanFinding[] = [];
  const errors: string[] = [];
  for (const t of tools) {
    const r = await runIt(repoDir, t.spec);
    if (!r.ok) {
      errors.push(`${t.name}: ${r.error}`);
      continue;
    }
    for (const f of r.findings) {
      if (t.dependency || inSubset.has(f.file)) findings.push({ ...f, directory: dirOf(f.file), tool: t.name });
    }
  }
  findings.sort((a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(a.tool, b.tool));

  const next: GardenerState = { ...state, hashes: { ...state.hashes } };
  if (partial) next.position = { dir: directory, cursor: subset[subset.length - 1]! };
  else {
    next.position = null;
    // A failed tool leaves the directory due so it is tried again.
    if (hash && errors.length === 0) next.hashes[directory] = hash;
  }

  if (findings.length === 0 && !partial) return { kind: 'clean', directory, state: next, errors };
  return { kind: 'findings', directory, findings, partial, state: next, errors };
}
