import { execFile } from 'node:child_process';
import type { Result, RunResult, Runner } from './types.ts';

const TIMEOUT_MS = 120_000;

// Read-only allow-list: anything else is refused before it reaches a process.
const GIT_READ = new Set(['log', 'show', 'rev-parse', 'rev-list', 'remote']);
const GH_READ = new Set(['pr', 'run', 'api']);
const GH_PR_READ = new Set(['list', 'view']);

export function isReadOnly(cmd: 'git' | 'gh', args: string[]): boolean {
  if (cmd === 'git') return GIT_READ.has(args[0] ?? '');
  if (!GH_READ.has(args[0] ?? '')) return false;
  if (args[0] === 'pr') return GH_PR_READ.has(args[1] ?? '');
  if (args[0] === 'run') return args[1] === 'list' || args[1] === 'view';
  // gh api is GET unless a method or body is given
  return !args.some(
    (a) =>
      a === '-X' ||
      a === '--method' ||
      a === '-f' ||
      a === '-F' ||
      a === '--input' ||
      a === '--field' ||
      a === '--raw-field',
  );
}

export const defaultRunner: Runner = (cmd, args, opts) =>
  new Promise<RunResult>((resolve) => {
    if (!isReadOnly(cmd, args)) {
      resolve({ ok: false, stdout: '', stderr: `refused non-read command: ${cmd} ${args[0]}`, code: 'EREFUSED' });
      return;
    }
    execFile(
      cmd,
      args,
      { cwd: opts.cwd, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (!err) resolve({ ok: true, stdout });
        else {
          const e = err as NodeJS.ErrnoException & { killed?: boolean };
          resolve({
            ok: false,
            stdout: stdout ?? '',
            stderr: e.killed ? `timed out after ${TIMEOUT_MS / 1000}s` : (stderr ?? ''),
            code: e.code ?? null,
          });
        }
      },
    );
  });

/** Turns a failed run into a short human reason. */
export function reasonFor(cmd: 'git' | 'gh', r: Extract<RunResult, { ok: false }>): string {
  const text = r.stderr.toLowerCase();
  if (r.code === 'ENOENT') return `${cmd} not found`;
  if (text.includes('timed out')) return `${cmd} timed out`;
  if (text.includes('rate limit')) return 'rate limit exceeded';
  if (/gh auth login|not logged in|authentication|gh_token/.test(text)) return 'gh not authenticated';
  if (/no git remotes|none of the git remotes|no such remote|not a github/.test(text)) return 'no remote';
  if (text.includes('not a git repository')) return 'not a git repository';
  const first = r.stderr.trim().split('\n')[0];
  return `${cmd} failed (${r.code ?? 'error'})${first ? `: ${first}` : ''}`;
}

export async function run(runner: Runner, cmd: 'git' | 'gh', args: string[], cwd: string): Promise<Result<string>> {
  let r: RunResult;
  try {
    r = await runner(cmd, args, { cwd });
  } catch (e) {
    r = { ok: false, stdout: '', stderr: String(e), code: (e as NodeJS.ErrnoException).code ?? null };
  }
  return r.ok ? { ok: true, data: r.stdout } : { ok: false, unavailable: reasonFor(cmd, r) };
}
