// packages/sf/src/errorlog.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
var MAX_BYTES = 200 * 1024;
function controlDir() {
  const has = (d) => fs.existsSync(path.join(d, "config.yml")) && fs.existsSync(path.join(d, "projects"));
  if (process.env.FACTORY_CONTROL) return path.resolve(process.env.FACTORY_CONTROL);
  if (has(process.cwd())) return process.cwd();
  const sample = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "examples", "factory");
  return has(sample) ? sample : os.tmpdir();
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
    const dir = path.join(controlDir(), ".dispatcher");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${name}.log`);
    try {
      if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
    } catch {
    }
    const body = String(err && err.stack ? err.stack : err ?? "").replace(/\s+$/, "").slice(0, 2e4);
    fs.appendFileSync(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${errorHeadline(err)}
${body}

`);
    return file;
  } catch {
    return "";
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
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
