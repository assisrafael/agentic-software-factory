// The engine's local HTTP server, the foundation for the control app: reads, streams and dispatcher controls.
//
//   FACTORY_SERVER_TOKEN=<secret> node dist/server.mjs     (refuses to start without a token)
//
// Settings (environment): FACTORY_SERVER_TOKEN (required), FACTORY_SERVER_HOST (default 0.0.0.0: the box
// publishes the port on the host's loopback only), FACTORY_SERVER_PORT (default 8787). Every route sits under
// /v1 and every request must carry `Authorization: Bearer <token>`. Other server tasks add routes with route().

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { currentGraph } from './graph.ts';
import { EVENTS, ELIGIBLE, PROJECTS_DIR, TASKS_DIR, listProjects, loadConfig, taskStore } from './lib.ts';
import { LOG, clean, readTail } from './view-format.ts';
import { buildView } from './view-build.ts';
import { projectDetail, taskDetail } from './view-detail.ts';
import {
  addTask,
  markDone,
  projectAction,
  taskAction,
  requestStop,
  setField,
  setPaused,
  SET_FIELDS,
} from './view-actions.ts';
import { newProject } from './projects.ts';
import { SessionLimitError, SessionManager, allowedFile, FILE_DIRS, type Session } from './sessions.ts';
import { PROJECT_ACTIONS } from './view-detail.ts';

import {
  API_VERSION,
  DEFAULT_PORT,
  consumeCode,
  failureDelay,
  isMintedToken,
  mintToken,
  removeExpired,
  resetFailures,
  writePairing,
} from './pairing.ts';
export { API_VERSION, DEFAULT_PORT };
export const DEFAULT_HOST = '0.0.0.0';
const PREFIX = `/${API_VERSION}`;

export type Params = Record<string, string>;
export type Handler = (req: http.IncomingMessage, url: URL, params: Params) => unknown | Promise<unknown>;

// A handler throws this to answer with a JSON error other than 200.
export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const routes = new Map<string, Map<string, Handler>>(); // path (under the prefix) -> method -> handler

// Register a route: `path` is relative to the version prefix (for example `/health`).
export function route(path: string, handler: Handler, method = 'GET'): void {
  const methods = routes.get(path) ?? new Map<string, Handler>();
  methods.set(method.toUpperCase(), handler);
  routes.set(path, methods);
}

// Find the route for a path: an exact path first, then patterns with `:name` segments (one segment each).
function match(path: string): { methods: Map<string, Handler>; params: Params } | undefined {
  const exact = routes.get(path);
  if (exact) return { methods: exact, params: {} };
  const parts = path.split('/');
  for (const [pattern, methods] of routes) {
    if (!pattern.includes('/:')) continue;
    const pp = pattern.split('/');
    if (pp.length !== parts.length) continue;
    const params: Params = {};
    let ok = true;
    for (let i = 0; i < pp.length && ok; i++) {
      if (pp[i]!.startsWith(':')) {
        try {
          params[pp[i]!.slice(1)] = decodeURIComponent(parts[i]!);
        } catch {
          ok = false;
        }
        if (!parts[i]) ok = false;
      } else ok = pp[i] === parts[i];
    }
    if (ok) return { methods, params };
  }
  return undefined;
}

route('/health', () => ({
  status: 'ok',
  server: 'sf-engine',
  api_version: API_VERSION,
}));

// ---------------------------------------------------------------- dispatcher control (writes, POST only)
// The same actions as the sidebar commands. Starting the dispatcher is the box's job (container control): the
// server only reports whether it runs. An action the engine refuses answers 409 with the engine's own message.
function dispatcherState() {
  const v = buildView();
  return { running: v.running, paused: v.paused, heartbeatAge: v.heartbeatAge };
}
function act(message: string): {
  ok: true;
  message: string;
  state: ReturnType<typeof dispatcherState>;
} {
  if (/^(dispatcher is not running|could not find)/.test(message)) throw new HttpError(409, 'refused', message);
  return { ok: true, message, state: dispatcherState() };
}
route('/dispatcher', () => dispatcherState());
route('/dispatcher/pause', () => act(setPaused(true)), 'POST');
route(
  '/dispatcher/resume',
  () => {
    if (!dispatcherState().running) throw new HttpError(409, 'refused', 'dispatcher is not running');
    return act(setPaused(false));
  },
  'POST',
);
route('/dispatcher/stop', () => act(requestStop()), 'POST');

// ---------------------------------------------------------------- task writes (POST, JSON body)
// The same engine functions as the command line (addTask, setField). Input is checked here first: a JSON object
// with only known keys and string values, so nothing but plain values reaches the engine. The engine builds its
// arguments as `--key=value` array entries (never a shell), so a value cannot add an argument. A refusal by the
// engine answers 409 with its message unchanged and nothing is written.
const MAX_BODY = 64 * 1024;
async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'invalid_request', 'request body is too large');
    chunks.push(c as Buffer);
  }
  let v: unknown;
  try {
    v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_request', 'the body must be a JSON object');
  }
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new HttpError(400, 'invalid_request', 'the body must be a JSON object');
  return v as Record<string, unknown>;
}
function checkFields(body: Record<string, unknown>, allowed: readonly string[], required: readonly string[]): void {
  for (const [k, v] of Object.entries(body)) {
    if (!allowed.includes(k)) throw new HttpError(400, 'invalid_request', `unknown field "${k.slice(0, 40)}"`);
    if (typeof v !== 'string') throw new HttpError(400, 'invalid_request', `"${k}" must be a string`);
  }
  for (const k of required)
    if (typeof body[k] !== 'string' || !(body[k] as string).trim())
      throw new HttpError(400, 'invalid_request', `"${k}" is required`);
}
const ADD_FIELDS = ['title', 'goal', 'details', 'acceptance', 'project', 'overlap', 'merge', 'priority'] as const;
route(
  '/tasks',
  async (req) => {
    const body = await readJson(req);
    checkFields(body, ADD_FIELDS, ['title']);
    const message = addTask(body);
    const m = /^added (\S+):/.exec(message);
    if (!m) throw new HttpError(409, 'refused', message);
    return { ok: true, message, task: m[1] };
  },
  'POST',
);
route(
  '/set-field',
  async (req) => {
    const body = await readJson(req);
    checkFields(body, ['kind', 'name', 'field', 'value'], ['kind', 'name', 'field', 'value']);
    if (!['task', 'project'].includes(body.kind as string))
      throw new HttpError(400, 'invalid_request', '"kind" is task or project');
    if (!SET_FIELDS.includes(body.field as never))
      throw new HttpError(400, 'invalid_request', `"field" is one of ${SET_FIELDS.join(', ')}`);
    const message = setField(body.kind as string, body.name as string, body.field as string, body.value);
    if (!/: set /.test(message)) throw new HttpError(409, 'refused', message);
    return { ok: true, message };
  },
  'POST',
);

// Retry, cancel and done run the sidebar's functions (taskAction, markDone). A refusal is told from success by the
// task file: an action that worked changed it (the status), a refused one wrote nothing.
const TASK_ACTIONS = ['retry', 'cancel', 'done'];
route(
  '/tasks/:name/:action',
  async (_req, _url, p) => {
    const action = p.action ?? '';
    if (!TASK_ACTIONS.includes(action)) throw new HttpError(404, 'not_found', `unknown task action "${clean(action)}"`);
    const t = taskStore.list().find((x) => x.name === p.name);
    if (!t) throw new HttpError(404, 'not_found', 'unknown task');
    const before = fs.readFileSync(t.file, 'utf8');
    const message = action === 'done' ? markDone(t.name) : await taskAction(action, t.name);
    if (fs.readFileSync(t.file, 'utf8') === before) throw new HttpError(409, 'refused', message);
    return { ok: true, message };
  },
  'POST',
);

// ---------------------------------------------------------------- project writes (POST)
// Draft runs `project draft`; the actions run `projectAction` (the sidebar's), whose refusal messages come back
// as 409 unchanged. A refusal is told from success by the project file: an action that worked changed it.
route(
  '/projects',
  async (req) => {
    const body = await readJson(req);
    checkFields(body, ['name', 'id', 'priority', 'goal'], ['name', 'id']);
    let message: string;
    try {
      message = newProject(
        body.name as string,
        body.id as string,
        body.priority as string | undefined,
        true,
        body.goal as string | undefined,
      );
    } catch (e) {
      throw new HttpError(409, 'refused', clean((e as Error).message));
    }
    return { ok: true, message, project: body.id };
  },
  'POST',
);
route(
  '/projects/:id/:action',
  (_req, _url, p) => {
    const action = p.action === 'done' ? 'close' : p.action; // `done` is the command's name for close
    if (!PROJECT_ACTIONS.includes(action as never))
      throw new HttpError(404, 'not_found', `unknown project action "${clean(p.action ?? '')}"`);
    const q = (p.id ?? '').toLowerCase();
    const proj = listProjects().find((x) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
    if (!proj) throw new HttpError(404, 'not_found', 'unknown project');
    const before = fs.readFileSync(proj.file, 'utf8');
    const message = projectAction(action, proj.id);
    if (fs.readFileSync(proj.file, 'utf8') === before) throw new HttpError(409, 'refused', message);
    return { ok: true, message };
  },
  'POST',
);

// ---------------------------------------------------------------- streams (server-sent events)
// A handler may return a Stream to take over the response. Streams are read-only, end when the client leaves
// (every timer and watcher is released then) and send a keep-alive comment while idle.
export class Stream {
  start: (req: http.IncomingMessage, res: http.ServerResponse) => void;
  constructor(start: (req: http.IncomingMessage, res: http.ServerResponse) => void) {
    this.start = start;
  }
}
export const STREAM_TIMING = { keepAliveMs: 15000 };

function openSse(req: http.IncomingMessage, res: http.ServerResponse, onClose: () => void) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write(': connected\n\n');
  const keep = setInterval(() => res.write(': keep-alive\n\n'), STREAM_TIMING.keepAliveMs);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(keep);
    onClose();
    if (!res.writableEnded) res.end();
  };
  req.on('close', close);
  res.on('close', close);
  res.on('error', close);
  return {
    event: (name: string, data: unknown, id?: number) => {
      if (!closed)
        res.write(`${id === undefined ? '' : `id: ${id}\n`}event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close,
  };
}

// ---------------------------------------------------------------- Claude Code sessions
// Headless sessions run by the session manager. A flow starts one from a ready-made prompt (the plugin's own
// commands); no flow means the text is sent as is. The event stream replays from the start (or after the
// `Last-Event-ID` header / `after` query value) and then follows live: replay and subscription happen in the same
// tick, so a reconnect loses and repeats nothing. Event ids are the session's event sequence numbers.
let manager: SessionManager | undefined;
export function setSessionManager(m: SessionManager | undefined): void {
  manager = m;
}
function sessions(): SessionManager {
  if (!manager) {
    const w = loadConfig().workers;
    const extra: string[] = [];
    if (w.model) extra.push('--model', String(w.model));
    if (w.permission_mode) extra.push('--permission-mode', String(w.permission_mode));
    manager = new SessionManager({
      command: w.claude_command || 'claude',
      extraArgs: extra,
    });
  }
  return manager;
}
export const SESSION_FLOWS: Record<string, string> = {
  project: '/sf:project:plan',
  task: '/sf:task:add',
};
const sessionInfo = (s: Session) => ({
  id: s.id,
  state: s.state,
  exitCode: s.exitCode,
  events: s.events.length,
  startedAt: s.events[0]?.at ?? null,
  pendingQuestions: s.pendingQuestions,
});
const getSession = (id: string | undefined): Session => {
  const s = sessions().get(id ?? '');
  if (!s) throw new HttpError(404, 'not_found', 'unknown session');
  return s;
};
route('/sessions', () => ({ sessions: sessions().list().map(sessionInfo) }));
route(
  '/sessions',
  async (req) => {
    const body = await readJson(req);
    checkFields(body, ['flow', 'prompt'], ['prompt']);
    const flow = body.flow as string | undefined;
    if (flow !== undefined && !(flow in SESSION_FLOWS))
      throw new HttpError(400, 'invalid_request', `"flow" is one of ${Object.keys(SESSION_FLOWS).join(', ')}`);
    const prompt = flow ? `${SESSION_FLOWS[flow]} ${body.prompt as string}` : (body.prompt as string);
    try {
      return { ok: true, session: sessionInfo(sessions().start(prompt)) };
    } catch (e) {
      if (e instanceof SessionLimitError) throw new HttpError(409, 'refused', e.message);
      throw e;
    }
  },
  'POST',
);
route('/sessions/:id', (_req, _url, p) => sessionInfo(getSession(p.id)));
route(
  '/sessions/:id/messages',
  async (req, _url, p) => {
    const s = getSession(p.id);
    const body = await readJson(req);
    checkFields(body, ['text'], ['text']);
    if (s.state !== 'running') throw new HttpError(409, 'refused', `session is not running (${s.state})`);
    s.send(body.text as string);
    return { ok: true, session: sessionInfo(s) };
  },
  'POST',
);
route('/sessions/:id/questions', (_req, _url, p) => ({
  questions: getSession(p.id).pendingQuestions,
}));
route(
  '/sessions/:id/questions/:qid/answer',
  async (req, _url, p) => {
    const s = getSession(p.id);
    const body = await readJson(req);
    const extra = Object.keys(body).find((k) => k !== 'answers');
    if (extra) throw new HttpError(400, 'invalid_request', `unknown field "${extra.slice(0, 40)}"`);
    const a = body.answers;
    if (
      !Array.isArray(a) ||
      !a.every((x) => typeof x === 'string' || (Array.isArray(x) && x.every((y) => typeof y === 'string')))
    )
      throw new HttpError(400, 'invalid_request', '"answers" is a list with a text or a list of texts per question');
    if (!s.pendingQuestions.some((q) => q.id === p.qid))
      throw new HttpError(404, 'not_found', 'no such pending question');
    if (s.state !== 'running') throw new HttpError(409, 'refused', `session is not running (${s.state})`);
    try {
      s.answer(p.qid!, a as (string | string[])[]);
    } catch (e) {
      throw new HttpError(400, 'invalid_request', (e as Error).message);
    }
    return { ok: true, session: sessionInfo(s) };
  },
  'POST',
);
// Files a session created or changed (project and task files only), read-only. The path is a query value and is
// checked before anything is read: relative, no parent folders, inside projects/ or tasks/, and in the session's list.
route('/sessions/:id/files', (_req, _url, p) => ({
  files: getSession(p.id).files(),
}));
route('/sessions/:id/files/content', (_req, url, p) => {
  const s = getSession(p.id);
  const rel = url.searchParams.get('path') ?? '';
  const real = allowedFile(s.root, rel);
  if (!real) throw new HttpError(400, 'invalid_request', `"path" must be a file inside ${FILE_DIRS.join(' or ')}`);
  if (!s.files().includes(rel)) throw new HttpError(404, 'not_found', 'the session did not create or change that file');
  return { path: rel, content: fs.readFileSync(real, 'utf8') };
});
route(
  '/sessions/:id/stop',
  async (_req, _url, p) => {
    const s = getSession(p.id);
    if (s.state !== 'running') throw new HttpError(409, 'refused', `session is not running (${s.state})`);
    await s.stop();
    return { ok: true, session: sessionInfo(s) };
  },
  'POST',
);
route('/sessions/:id/events', (_req, url, p) => {
  const s = getSession(p.id);
  return new Stream((req, res) => {
    let off = () => {};
    const sse = openSse(req, res, () => off());
    const raw = req.headers['last-event-id'] ?? url.searchParams.get('after');
    const after = raw === undefined || raw === null || raw === '' ? -1 : Number(raw);
    const from = Number.isInteger(after) && after >= -1 ? after : -1;
    const emit = (e: (typeof s.events)[number]) => sse.event('session', e, e.seq);
    for (const e of s.events) if (e.seq > from) emit(e);
    if (s.state !== 'running') {
      sse.event('end', sessionInfo(s));
      return sse.close();
    }
    off = s.onEvent(emit);
    void s.done.then(() => {
      sse.event('end', sessionInfo(s));
      sse.close();
    });
  });
});

// ---------------------------------------------------------------- pairing (the one route without a bearer token)
// The body carries the one-time code from `.dispatcher/connection.json`. Every refusal (wrong, missing, used,
// expired, malformed) is the same answer, after a delay that grows with repeated failures. The code and the
// minted token are never logged or put in an error.
const PAIR_REFUSED = new HttpError(401, 'unauthorized', 'pairing refused');
route(
  '/pair',
  async (req) => {
    let code: unknown;
    try {
      code = (await readJson(req)).code;
    } catch {}
    if (consumeCode(code)) {
      resetFailures();
      return { token: mintToken() };
    }
    await new Promise((r) => setTimeout(r, failureDelay()));
    throw PAIR_REFUSED;
  },
  'POST',
);

// Constant-time comparison; hashing first makes both sides the same length.
export function tokenMatches(given: string, expected: string): boolean {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(given), h(expected));
}

function send(res: http.ServerResponse, status: number, body: unknown, headers: http.OutgoingHttpHeaders = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(text);
}

export function createServer(token: string): http.Server {
  if (!token) throw new Error('a token is required');
  return http.createServer((req, res) => {
    void handle(req, res);
  });

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const isPair = req.method === 'POST' && (req.url ?? '').split('?')[0]!.replace(/\/+$/, '') === `${PREFIX}/pair`;
      const m = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''));
      if (!isPair && (!m || !(tokenMatches(m[1]!, token) || isMintedToken(m[1]!)))) {
        return send(
          res,
          401,
          { error: 'unauthorized', message: 'a valid token is required' },
          { 'www-authenticate': 'Bearer' },
        );
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const p = url.pathname.replace(/\/+$/, '') || '/';
      const hit = p.startsWith(`${PREFIX}/`) ? match(p.slice(PREFIX.length)) : undefined;
      const methods = hit?.methods;
      if (!methods) return send(res, 404, { error: 'not_found', message: 'unknown route' });
      const handler = methods.get((req.method ?? 'GET').toUpperCase());
      if (!handler) {
        return send(
          res,
          405,
          { error: 'method_not_allowed', message: 'method not allowed' },
          { allow: [...methods.keys()].join(', ') },
        );
      }
      const out = await handler(req, url, hit!.params);
      if (out instanceof Stream) return out.start(req, res);
      send(res, 200, out);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.code, message: err.message });
      send(res, 500, {
        error: 'internal_error',
        message: 'internal server error',
      }); // never echo the error: it could carry secrets
    }
  }
}

export function listen(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
}

export async function main(env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const token = env.FACTORY_SERVER_TOKEN ?? '';
  if (!token) {
    console.error('error: FACTORY_SERVER_TOKEN is not set; the server will not start without a token');
    return 1;
  }
  const port = env.FACTORY_SERVER_PORT ? Number(env.FACTORY_SERVER_PORT) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('error: FACTORY_SERVER_PORT must be a whole number from 0 to 65535');
    return 1;
  }
  const host = env.FACTORY_SERVER_HOST || DEFAULT_HOST;
  const server = createServer(token);
  try {
    await listen(server, port, host);
  } catch (err: any) {
    console.error(`error: cannot listen on ${host}:${port}: ${err?.code ?? 'failed'}`);
    return 1;
  }
  const bound = (server.address() as { port: number }).port;
  console.log(`sf server listening on ${host}:${bound} (api ${API_VERSION})`);
  try {
    removeExpired();
    writePairing({ port: bound });
  } catch {
    console.error('warning: could not write the pairing file'); // never print the code
  }
  return 0; // the listening server keeps the process alive
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main();
  if (code) process.exit(code);
}
