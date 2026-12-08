// Session manager: headless Claude Code sessions for creating projects and tasks, run in the factory folder as the
// box user. A session is a long-lived `claude -p --input-format stream-json --output-format stream-json` process:
// its stdout events are stored in order (in memory and in a transcript file that outlives the process), user
// messages go to its stdin, and it ends on request, on its time limit or when it exits. Worker agents are never
// steered through here. Spawning is asynchronous (like `run()` in lib-run.ts), so the event loop stays free.

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { CONTROL, STATE } from './lib-config.ts';

export class SessionLimitError extends Error {
  readonly max: number;
  constructor(max: number) {
    super(`Too many sessions: ${max} already running; stop one or wait for it to end`);
    this.name = 'SessionLimitError';
    this.max = max;
  }
}

export type SessionState = 'running' | 'exited' | 'stopped' | 'timeout' | 'failed';
export type SessionEvent = { seq: number; at: number; dir: 'in' | 'out' | 'err'; event: unknown };

export type SessionManagerOptions = {
  /** Sessions that may run at once (default 2). */
  maxSessions?: number;
  /** Seconds a session may live before it is killed (default 1800). */
  timeoutSeconds?: number;
  /** The executable (config `workers.claude_command`; default `claude`). */
  command?: string;
  /** Arguments after the stream-json flags (model, permission mode, deny rules). */
  extraArgs?: string[];
  /** Always the factory folder unless a test says otherwise. */
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** Where transcripts are written (default `.dispatcher/sessions`). */
  transcriptDir?: string;
  /** Milliseconds between SIGTERM and SIGKILL on stop (default 3000). */
  killGraceMs?: number;
};

export const SESSION_ARGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];

export class Session {
  readonly events: SessionEvent[] = [];
  state: SessionState = 'running';
  exitCode: number | null = null;
  readonly done: Promise<void>;
  private child: ChildProcess;
  private buf = '';
  private fd: number;
  private timer: ReturnType<typeof setTimeout>;
  private requested: SessionState | null = null;
  private listeners = new Set<(e: SessionEvent) => void>();

  readonly id: string;
  readonly transcriptPath: string;

  constructor(
    id: string,
    transcriptPath: string,
    opts: Required<Pick<SessionManagerOptions, 'command' | 'cwd' | 'killGraceMs'>> & {
      args: string[];
      env: NodeJS.ProcessEnv;
      timeoutMs: number;
    },
    prompt: string,
  ) {
    this.id = id;
    this.transcriptPath = transcriptPath;
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
    this.fd = fs.openSync(transcriptPath, 'a', 0o600);
    this.child = spawn(opts.command, opts.args, { cwd: opts.cwd, env: opts.env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdin!.on('error', () => {
      /* the process ended before reading: its exit tells the rest */
    });
    this.child.stdout!.on('data', (d: Buffer) => this.onData(d.toString('utf8')));
    this.child.stderr!.on('data', (d: Buffer) => this.record('err', d.toString('utf8')));
    this.timer = setTimeout(() => this.end('timeout', opts.killGraceMs), opts.timeoutMs);
    this.done = new Promise((resolve) => {
      this.child.on('error', (e) => {
        this.record('err', e.message);
        this.finish('failed', null, resolve);
      });
      this.child.on('close', (code) => this.finish(this.requested ?? 'exited', code, resolve));
    });
    this.send(prompt);
  }

  private finish(state: SessionState, code: number | null, resolve: () => void): void {
    if (this.fd < 0) return;
    clearTimeout(this.timer);
    if (this.buf.trim()) this.parseLine(this.buf);
    this.buf = '';
    this.state = state;
    this.exitCode = code;
    fs.closeSync(this.fd);
    this.fd = -1;
    resolve();
  }

  private record(dir: SessionEvent['dir'], event: unknown): void {
    if (this.fd < 0) return;
    const e: SessionEvent = { seq: this.events.length, at: Date.now(), dir, event };
    this.events.push(e);
    fs.writeSync(this.fd, JSON.stringify(e) + '\n');
    for (const l of this.listeners) l(e);
  }

  private parseLine(line: string): void {
    if (!line.trim()) return;
    try {
      this.record('out', JSON.parse(line));
    } catch {
      this.record('out', line); // not JSON: kept as text, never dropped
    }
  }

  private onData(s: string): void {
    this.buf += s;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 1);
      this.parseLine(line);
    }
  }

  /** Sends a user message to the running session. */
  send(text: string): void {
    if (this.state !== 'running') throw new Error(`Session ${this.id} is not running (${this.state})`);
    const msg = { type: 'user', message: { role: 'user', content: text } };
    this.record('in', msg);
    this.child.stdin!.write(JSON.stringify(msg) + '\n');
  }

  /** Calls `fn` for every event recorded from now on; returns the unsubscribe function. */
  onEvent(fn: (e: SessionEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private end(state: SessionState, graceMs: number): void {
    if (this.state !== 'running') return;
    this.requested ??= state;
    this.child.stdin!.end();
    this.child.kill('SIGTERM');
    const t = setTimeout(() => this.child.kill('SIGKILL'), graceMs);
    t.unref();
    void this.done.then(() => clearTimeout(t));
  }

  /** Ends the session: closes its input, then terminates it (killed after the grace period). */
  async stop(graceMs = 3000): Promise<void> {
    this.end('stopped', graceMs);
    await this.done;
  }
}

export class SessionManager {
  private sessions = new Map<string, Session>();
  private o: Required<Omit<SessionManagerOptions, 'env' | 'extraArgs'>> & {
    env: NodeJS.ProcessEnv;
    extraArgs: string[];
  };

  constructor(opts: SessionManagerOptions = {}) {
    this.o = {
      maxSessions: opts.maxSessions ?? 2,
      timeoutSeconds: opts.timeoutSeconds ?? 1800,
      command: opts.command ?? 'claude',
      extraArgs: opts.extraArgs ?? [],
      cwd: opts.cwd ?? CONTROL,
      env: opts.env ?? process.env,
      transcriptDir: opts.transcriptDir ?? path.join(STATE, 'sessions'),
      killGraceMs: opts.killGraceMs ?? 3000,
    };
  }

  get running(): number {
    return [...this.sessions.values()].filter((s) => s.state === 'running').length;
  }

  /** Starts a session with its opening prompt. Throws SessionLimitError at the concurrency limit. */
  start(prompt: string): Session {
    if (this.running >= this.o.maxSessions) throw new SessionLimitError(this.o.maxSessions);
    const id = randomUUID();
    const s = new Session(
      id,
      path.join(this.o.transcriptDir, `${id}.jsonl`),
      {
        command: this.o.command,
        cwd: this.o.cwd,
        killGraceMs: this.o.killGraceMs,
        args: [...SESSION_ARGS, ...this.o.extraArgs],
        env: this.o.env,
        timeoutMs: this.o.timeoutSeconds * 1000,
      },
      prompt,
    );
    this.sessions.set(id, s);
    return s;
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  list(): Session[] {
    return [...this.sessions.values()];
  }

  /** The full transcript of a session, running or ended, read from its file. */
  transcript(id: string): SessionEvent[] {
    const s = this.sessions.get(id);
    if (!s) throw new Error(`No session ${id}`);
    return fs
      .readFileSync(s.transcriptPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as SessionEvent);
  }

  send(id: string, text: string): void {
    const s = this.sessions.get(id);
    if (!s) throw new Error(`No session ${id}`);
    s.send(text);
  }

  async stop(id: string): Promise<void> {
    await this.sessions.get(id)?.stop(this.o.killGraceMs);
  }

  async stopAll(): Promise<void> {
    await Promise.all(this.list().map((s) => s.stop(this.o.killGraceMs)));
  }
}
