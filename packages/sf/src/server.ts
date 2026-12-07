// The engine's local HTTP server, the foundation for the control app. Read-only: health and the dashboard snapshot.
//
//   FACTORY_SERVER_TOKEN=<secret> node dist/server.mjs     (refuses to start without a token)
//
// Settings (environment): FACTORY_SERVER_TOKEN (required), FACTORY_SERVER_HOST (default 0.0.0.0: the box
// publishes the port on the host's loopback only), FACTORY_SERVER_PORT (default 8787). Every route sits under
// /v1 and every request must carry `Authorization: Bearer <token>`. Other server tasks add routes with route().

import crypto from 'node:crypto';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { buildView } from './view-build.ts';

export const API_VERSION = 'v1';
export const DEFAULT_PORT = 8787;
export const DEFAULT_HOST = '0.0.0.0';
const PREFIX = `/${API_VERSION}`;

export type Handler = (req: http.IncomingMessage, url: URL) => unknown | Promise<unknown>;
const routes = new Map<string, Map<string, Handler>>(); // path (under the prefix) -> method -> handler

// Register a route: `path` is relative to the version prefix (for example `/health`).
export function route(path: string, handler: Handler, method = 'GET'): void {
  const methods = routes.get(path) ?? new Map<string, Handler>();
  methods.set(method.toUpperCase(), handler);
  routes.set(path, methods);
}

route('/health', () => ({ status: 'ok', server: 'sf-engine', api_version: API_VERSION }));

// The dashboard snapshot: exactly what `view json` prints, computed by the engine's view code.
route('/dashboard', () => buildView());

// Constant-time comparison; hashing first makes both sides the same length.
export function tokenMatches(given: string, expected: string): boolean {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(given), h(expected));
}

function send(res: http.ServerResponse, status: number, body: unknown, headers: http.OutgoingHttpHeaders = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(text);
}

export function createServer(token: string): http.Server {
  if (!token) throw new Error('a token is required');
  return http.createServer((req, res) => {
    void handle(req, res);
  });

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const m = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''));
      if (!m || !tokenMatches(m[1]!, token)) {
        return send(
          res,
          401,
          { error: 'unauthorized', message: 'a valid token is required' },
          { 'www-authenticate': 'Bearer' },
        );
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const p = url.pathname.replace(/\/+$/, '') || '/';
      const methods = p.startsWith(`${PREFIX}/`) ? routes.get(p.slice(PREFIX.length)) : undefined;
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
      send(res, 200, await handler(req, url));
    } catch {
      send(res, 500, { error: 'internal_error', message: 'internal server error' }); // never echo the error: it could carry secrets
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
  console.log(`sf server listening on ${host}:${(server.address() as { port: number }).port} (api ${API_VERSION})`);
  return 0; // the listening server keeps the process alive
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main();
  if (code) process.exit(code);
}
