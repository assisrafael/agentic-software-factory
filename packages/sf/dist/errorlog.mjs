// packages/sf/src/errorlog.ts
import fs2 from "node:fs";
import os from "node:os";
import path2 from "node:path";

// packages/core/src/locations/index.ts
import fs from "node:fs";
import path from "node:path";
var isFactoryFolder = (d) => fs.existsSync(path.join(d, "config.yml")) && fs.existsSync(path.join(d, "projects"));
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path.resolve(env.CLAUDE_PLUGIN_ROOT) : path.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path.join(root, "..", "factory-control");
  if (fs.existsSync(sibling)) return path.resolve(sibling);
  const sample = path.join(root, "..", "..", "examples", "factory");
  if (fs.existsSync(sample)) return path.resolve(sample);
  return root;
}

// packages/sf/src/errorlog.ts
import { fileURLToPath } from "node:url";
var MAX_BYTES = 200 * 1024;
function controlDir() {
  const dir = locateFactory({ bundleDir: path2.dirname(fileURLToPath(import.meta.url)) });
  return fs2.existsSync(path2.join(dir, "config.yml")) || process.env.FACTORY_CONTROL ? dir : os.tmpdir();
}
function errorHeadline(err) {
  const text = String(err && err.stack ? `${err.name}: ${err.message}
${err.stack}` : err ?? "");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const hit = lines.find((l) => /^(\w*Error)\b.*[:\[]/.test(l) || /\bERR_[A-Z_]+\b/.test(l));
  return (hit ?? lines[0] ?? "unknown error").slice(0, 300);
}
function logError(name, err) {
  try {
    const dir = path2.join(controlDir(), ".dispatcher");
    fs2.mkdirSync(dir, { recursive: true });
    const file = path2.join(dir, `${name}.log`);
    try {
      if (fs2.statSync(file).size > MAX_BYTES) fs2.renameSync(file, `${file}.1`);
    } catch {
    }
    const body = String(err && err.stack ? err.stack : err ?? "").replace(/\s+$/, "").slice(0, 2e4);
    fs2.appendFileSync(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${errorHeadline(err)}
${body}

`);
    return file;
  } catch {
    return "";
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path2.resolve(process.argv[1])) {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || !rest.length) {
    console.error("usage: errorlog.mjs <name> <text>");
    process.exit(2);
  }
  console.log(logError(name, rest.join(" ")));
}
export {
  errorHeadline,
  logError
};
