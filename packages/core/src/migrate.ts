// Factory format migrations: ordered steps from version N to N+1, each planning edits to files of the factory folder.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULTS } from './config/defaults.ts';
import { stripComment } from './config/parse.ts';
import { FORMAT_FILE, FORMAT_VERSION, readFormatVersion } from './format/index.ts';

/** One file a step wants to write: `file` is relative to the factory folder, `after` is its full new content. */
export interface Change {
  file: string;
  after: string;
  summary: string;
}

/** What a step sees: the factory folder and a reader that already includes the edits of earlier steps. */
export interface MigrationContext {
  factory: string;
  /** Current content of a factory file (relative path), or null when it does not exist. */
  read(file: string): string | null;
}

export interface Migration {
  from: number;
  to: number;
  describe: string;
  plan(ctx: MigrationContext): Change[];
}

const show = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

/**
 * Adds every key (and section) of the defaults that config.yml lacks, as a commented line with its default,
 * so behaviour does not change and the key is discoverable. Keys go at the end of their section.
 */
export function addMissingConfigKeys(text: string): { text: string; added: string[] } {
  const lines = text.split('\n');
  const present = new Map<string, { keys: Set<string>; last: number }>();
  let section: string | null = null;
  lines.forEach((raw, i) => {
    const line = stripComment(raw).replace(/\s+$/, '');
    const m = line.match(/^(\s*)([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) return;
    if ((m[1] as string).length === 0 && m[3] === '') {
      section = m[2] as string;
      present.set(section, present.get(section) ?? { keys: new Set(), last: i });
    } else if (section && (m[1] as string).length > 0) {
      const s = present.get(section) as { keys: Set<string>; last: number };
      s.keys.add(m[2] as string);
      s.last = i;
    }
  });
  const added: string[] = [];
  const inserts = new Map<number, string[]>(); // after line index
  const tail: string[] = [];
  for (const [sec, keys] of Object.entries(DEFAULTS) as [string, Record<string, unknown>][]) {
    const have = present.get(sec);
    const missing = Object.entries(keys).filter(([k]) => !have?.keys.has(k));
    if (!missing.length) continue;
    for (const [k] of missing) added.push(`${sec}.${k}`);
    const rows = missing.map(([k, v]) => `  # ${k}: ${show(v)}`);
    if (have) inserts.set(have.last, [...(inserts.get(have.last) ?? []), ...rows]);
    else tail.push('', `# ${sec}:`, ...missing.map(([k, v]) => `#   ${k}: ${show(v)}`));
  }
  const out: string[] = [];
  lines.forEach((l, i) => {
    out.push(l, ...(inserts.get(i) ?? []));
  });
  if (tail.length) {
    while (out.length && out[out.length - 1] === '') out.pop();
    out.push(...tail, '');
  }
  return { text: out.join('\n'), added };
}

export const MIGRATIONS: Migration[] = [
  {
    from: 0,
    to: 1,
    describe: 'add missing config.yml keys as commented defaults, write .factory-version',
    plan(ctx) {
      const changes: Change[] = [];
      const cfg = ctx.read('config.yml');
      if (cfg !== null) {
        const r = addMissingConfigKeys(cfg);
        if (r.added.length)
          changes.push({
            file: 'config.yml',
            after: r.text,
            summary: `add commented defaults: ${r.added.join(', ')}`,
          });
      }
      changes.push({ file: FORMAT_FILE, after: '1\n', summary: 'set format version 1' });
      return changes;
    },
  },
];

export interface MigrationPlan {
  from: number;
  to: number;
  /** Final changes per file (a later step's edit of the same file replaces the earlier one, summaries are joined). */
  changes: (Change & { before: string | null })[];
}

/** Plans the migration from the factory's version to `target` without writing anything. */
export function planMigration(
  factory: string,
  target: number = FORMAT_VERSION,
  migrations: Migration[] = MIGRATIONS,
): MigrationPlan {
  const from = readFormatVersion(factory);
  const pending = new Map<string, string>();
  const original = (file: string): string | null => {
    try {
      return fs.readFileSync(path.join(factory, file), 'utf8');
    } catch {
      return null;
    }
  };
  const ctx: MigrationContext = { factory, read: (f) => pending.get(f) ?? original(f) };
  const byFile = new Map<string, Change & { before: string | null }>();
  let v = from;
  while (v < target) {
    const step = migrations.find((m) => m.from === v);
    if (!step) throw new Error(`no migration from format version ${v}`);
    for (const c of step.plan(ctx)) {
      pending.set(c.file, c.after);
      const prev = byFile.get(c.file);
      byFile.set(c.file, {
        ...c,
        before: prev ? prev.before : original(c.file),
        summary: prev ? `${prev.summary}; ${c.summary}` : c.summary,
      });
    }
    v = step.to;
  }
  const changes = [...byFile.values()].filter((c) => c.after !== c.before);
  return { from, to: v, changes };
}

/** Line-level summary of a change: `+n -m lines`. */
function lineDelta(before: string | null, after: string): string {
  const a = new Set((before ?? '').split('\n'));
  const b = new Set(after.split('\n'));
  const plus = [...b].filter((l) => !a.has(l)).length;
  const minus = [...a].filter((l) => !b.has(l)).length;
  return `+${plus} -${minus}`;
}

export const BACKUP_DIR = '.dispatcher/migrate-backup';

/**
 * Runs the migration (or only reports it with `dryRun`) and returns the report lines.
 * Every file that existed is copied to `.dispatcher/migrate-backup/<stamp>/` before it is overwritten.
 */
export function migrateFactory(
  factory: string,
  opts: { dryRun?: boolean; target?: number; migrations?: Migration[]; now?: Date } = {},
): string[] {
  const target = opts.target ?? FORMAT_VERSION;
  const found = readFormatVersion(factory);
  if (found > target)
    throw new Error(
      `factory format version ${found} is newer than this plugin supports (version ${target}): update the plugin`,
    );
  const plan = planMigration(factory, target, opts.migrations);
  if (found === target || !plan.changes.length) {
    return [`factory format is up to date (version ${found})`];
  }
  const dry = !!opts.dryRun;
  const out = [`${dry ? 'would migrate' : 'migrating'} factory format ${plan.from} -> ${plan.to}`];
  const stamp = (opts.now ?? new Date()).toISOString().replace(/[:.]/g, '-');
  for (const c of plan.changes) {
    const target = path.join(factory, c.file);
    if (!dry) {
      if (c.before !== null) {
        const b = path.join(factory, BACKUP_DIR, stamp, c.file);
        fs.mkdirSync(path.dirname(b), { recursive: true });
        fs.writeFileSync(b, c.before);
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, c.after);
    }
    out.push(
      `${dry ? 'would change' : 'changed'} ${c.file} (${c.before === null ? 'new file' : lineDelta(c.before, c.after)}): ${c.summary}`,
    );
  }
  if (!dry && plan.changes.some((c) => c.before !== null)) out.push(`backups: ${path.join(BACKUP_DIR, stamp)}/`);
  return out;
}
