// packages/sf/src/server.ts
import crypto from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
var API_VERSION = "v1";
var DEFAULT_PORT = 8787;
var DEFAULT_HOST = "0.0.0.0";
var PREFIX = `/${API_VERSION}`;
var routes = /* @__PURE__ */ new Map();
function route(path, handler, method = "GET") {
  const methods = routes.get(path) ?? /* @__PURE__ */ new Map();
  methods.set(method.toUpperCase(), handler);
  routes.set(path, methods);
}
route("/health", () => ({ status: "ok", server: "sf-engine", api_version: API_VERSION }));
function tokenMatches(given, expected) {
  const h = (s) => crypto.createHash("sha256").update(s).digest();
  return crypto.timingSafeEqual(h(given), h(expected));
}
function send(res, status, body, headers = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(text);
}
function createServer(token) {
  if (!token) throw new Error("a token is required");
  return http.createServer((req, res) => {
    void handle(req, res);
  });
  async function handle(req, res) {
    try {
      const m = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""));
      if (!m || !tokenMatches(m[1], token)) {
        return send(
          res,
          401,
          { error: "unauthorized", message: "a valid token is required" },
          { "www-authenticate": "Bearer" }
        );
      }
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname.replace(/\/+$/, "") || "/";
      const methods = p.startsWith(`${PREFIX}/`) ? routes.get(p.slice(PREFIX.length)) : void 0;
      if (!methods) return send(res, 404, { error: "not_found", message: "unknown route" });
      const handler = methods.get((req.method ?? "GET").toUpperCase());
      if (!handler) {
        return send(
          res,
          405,
          { error: "method_not_allowed", message: "method not allowed" },
          { allow: [...methods.keys()].join(", ") }
        );
      }
      send(res, 200, await handler(req, url));
    } catch {
      send(res, 500, { error: "internal_error", message: "internal server error" });
    }
  }
}
function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });
}
async function main(env = process.env) {
  const token = env.FACTORY_SERVER_TOKEN ?? "";
  if (!token) {
    console.error("error: FACTORY_SERVER_TOKEN is not set; the server will not start without a token");
    return 1;
  }
  const port = env.FACTORY_SERVER_PORT ? Number(env.FACTORY_SERVER_PORT) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error("error: FACTORY_SERVER_PORT must be a whole number from 0 to 65535");
    return 1;
  }
  const host = env.FACTORY_SERVER_HOST || DEFAULT_HOST;
  const server = createServer(token);
  try {
    await listen(server, port, host);
  } catch (err) {
    console.error(`error: cannot listen on ${host}:${port}: ${err?.code ?? "failed"}`);
    return 1;
  }
  console.log(`sf server listening on ${host}:${server.address().port} (api ${API_VERSION})`);
  return 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main();
  if (code) process.exit(code);
}
export {
  API_VERSION,
  DEFAULT_HOST,
  DEFAULT_PORT,
  createServer,
  listen,
  main,
  route,
  tokenMatches
};
