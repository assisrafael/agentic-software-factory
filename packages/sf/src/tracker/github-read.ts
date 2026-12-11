// The read side of the GitHub adapter: list the open issues that carry the import label, with a conditional request
// (ETag) so an unchanged list costs no quota, and keep only issues by trusted authors. gh runs through the engine runner.
import fs from "node:fs";
import path from "node:path";
import type { Config } from "@software-factory/core";
import { STATE, run } from "../lib.ts";
import { authorCheck } from "../feedback.ts";
import type { TrackerItem } from "./adapter.ts";

export const CACHE_FILE = path.join(STATE, "tracker-cache.json");

interface Cache {
  /** Cache entries by repo and label, so a changed setting never reuses another list. */
  lists: Record<string, { etag: string; items: TrackerItem[] }>;
  /** Authors already reported as not trusted, so each is logged once. */
  skipped: string[];
}

export interface FetchResult {
  /** Trusted items. Empty with `ok: false` when the fetch failed: the caller must then change nothing. */
  items: TrackerItem[];
  ok: boolean;
  /** True when GitHub answered "not modified" and the cached list was reused. */
  cached: boolean;
  error?: string;
}

export interface FetchOptions {
  cwd: string;
  log?: (line: string) => void;
  cacheFile?: string;
}

function readCache(file: string): Cache {
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8"));
    return {
      lists: v.lists ?? {},
      skipped: Array.isArray(v.skipped) ? v.skipped : [],
    };
  } catch {
    return { lists: {}, skipped: [] };
  }
}

function writeCache(file: string, c: Cache): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(c, null, 2));
  fs.renameSync(tmp, file);
}

/** Split `gh api -i` output into the status, the headers (lower-cased names) and the body. */
export function parseResponse(out: string): {
  status: number;
  headers: Record<string, string>;
  body: string;
} {
  const text = out.replace(/\r\n/g, "\n");
  const at = text.indexOf("\n\n");
  const head = at < 0 ? text : text.slice(0, at);
  const body = at < 0 ? "" : text.slice(at + 2);
  const [first = "", ...rest] = head.split("\n");
  const headers: Record<string, string> = {};
  for (const l of rest) {
    const i = l.indexOf(":");
    if (i > 0)
      headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  return {
    status: Number(first.match(/\s(\d{3})\b/)?.[1] ?? 0),
    headers,
    body,
  };
}

const nextLink = (h: Record<string, string>): string | null =>
  h["link"]?.match(/<([^>]+)>\s*;\s*rel="next"/)?.[1] ?? null;

const failure = (e: any): string =>
  String(e?.stderr || e?.message || e)
    .trim()
    .split("\n")[0]!
    .slice(0, 200);
const isNotModified = (e: any): boolean =>
  /\b304\b/.test(`${e?.stdout ?? ""}\n${e?.stderr ?? ""}${e?.message ?? ""}`);

/**
 * Fetch the open issues carrying `tracker.label`. A saved ETag is sent as If-None-Match; on 304 the cached list is
 * reused. Pull requests are dropped, as are issues by authors `tracker.authors` does not trust (each author is logged once).
 * A rate-limit or network error is logged and returned as `ok: false` with no items: nothing is changed.
 */
export async function fetchLabelledIssues(
  cfg: Config,
  opts: FetchOptions,
): Promise<FetchResult> {
  const log = opts.log ?? (() => {});
  const file = opts.cacheFile ?? CACHE_FILE;
  const cache = readCache(file);
  const label = cfg.tracker.label;
  const key = `${opts.cwd}\0${label}`;
  const saved = cache.lists[key];
  const url = `repos/{owner}/{repo}/issues?state=open&per_page=100&labels=${encodeURIComponent(label)}`;
  const args = ["api", "-i", url];
  if (saved?.etag) args.push("-H", `If-None-Match: ${saved.etag}`);

  let raw: TrackerRaw[];
  let cached = false;
  try {
    let out: string;
    try {
      out = await run("gh", args, {
        cwd: opts.cwd,
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (e) {
      if (saved && isNotModified(e)) out = "HTTP/2.0 304 Not Modified\n\n";
      else throw e;
    }
    const first = parseResponse(out);
    if (first.status === 304 && saved) {
      raw = saved.items as unknown as TrackerRaw[];
      cached = true;
    } else {
      if (first.status >= 400)
        throw new Error(`HTTP ${first.status} ${first.body.slice(0, 120)}`);
      raw = JSON.parse(first.body || "[]");
      let next = nextLink(first.headers);
      for (let i = 0; next && i < 20; i++) {
        const page = parseResponse(
          await run("gh", ["api", "-i", next], {
            cwd: opts.cwd,
            maxBuffer: 16 * 1024 * 1024,
          }),
        );
        if (page.status >= 400) throw new Error(`HTTP ${page.status}`);
        raw.push(...JSON.parse(page.body || "[]"));
        next = nextLink(page.headers);
      }
      raw = raw.filter((r) => !r.pull_request);
      const etag = first.headers["etag"];
      const items = raw.map(toItem);
      if (etag) cache.lists[key] = { etag, items };
      else delete cache.lists[key];
      writeCache(file, cache);
      return trust(cfg, opts, cache, file, items, false);
    }
  } catch (e) {
    const error = failure(e);
    log(`tracker fetch failed, tasks left untouched: ${error}`);
    return { items: [], ok: false, cached: false, error };
  }
  return trust(cfg, opts, cache, file, saved!.items as TrackerItem[], cached);
}

interface TrackerRaw {
  number: number;
  title: string;
  body: string | null;
  labels: ({ name: string } | string)[];
  state: string;
  html_url: string;
  user: { login: string } | null;
  pull_request?: unknown;
}

const toItem = (r: TrackerRaw): TrackerItem => ({
  key: String(r.number),
  title: r.title ?? "",
  body: r.body ?? "",
  labels: (r.labels ?? []).map((l) => (typeof l === "string" ? l : l.name)),
  open: r.state === "open",
  url: r.html_url ?? "",
  author: r.user?.login ?? "",
});

async function trust(
  cfg: Config,
  opts: FetchOptions,
  cache: Cache,
  file: string,
  items: TrackerItem[],
  cached: boolean,
): Promise<FetchResult> {
  const log = opts.log ?? (() => {});
  const allowed = authorCheck(
    { ...cfg, feedback: { ...cfg.feedback, authors: cfg.tracker.authors } },
    opts.cwd,
  );
  const kept: TrackerItem[] = [];
  let dirty = false;
  for (const it of items) {
    if (it.author && (await allowed(it.author))) {
      kept.push(it);
      continue;
    }
    const who = it.author || "(unknown)";
    if (!cache.skipped.includes(who)) {
      cache.skipped.push(who);
      dirty = true;
      log(`tracker: skipped issues by ${who}: not allowed by tracker.authors`);
    }
  }
  if (dirty) writeCache(file, cache);
  return { items: kept, ok: true, cached };
}
