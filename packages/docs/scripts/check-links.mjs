// Offline internal link checker for the built docs site.
// Usage: node scripts/check-links.mjs [distDir] [--base /prefix/]
// Scans every .html file under distDir, reports internal links whose target page
// does not exist and anchors whose id/name is missing on the target page.
// External links (any scheme: http, https, mailto, ...) are ignored and never fetched.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

function decode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function unescapeHtml(s) {
  const named = { quot: '"', lt: '<', gt: '>', amp: '&' };
  return s.replace(/&(?:#39|quot|lt|gt|amp);/g, (e) => (e === '&#39;' ? "'" : named[e.slice(1, -1)]));
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? unescapeHtml(m[1] ?? m[2] ?? m[3]) : undefined;
};

/** Hrefs of <a> tags and ids/names of every element in an HTML document. */
export function parseHtml(html) {
  const hrefs = [];
  const ids = new Set();
  // One pass: comments and script/style blocks are matched first so they are skipped, not stripped.
  const tokens = /<!--[\s\S]*?--!?>|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<[a-zA-Z][^>]*>/gi;
  for (const m of html.matchAll(tokens)) {
    const tag = m[0];
    if (tag.startsWith('<!--') || m[1]) continue;
    if (/^<a[\s>]/i.test(tag)) {
      const href = attr(tag, 'href');
      if (href !== undefined) hrefs.push(href);
    }
    const id = attr(tag, 'id');
    if (id) ids.add(id);
    if (/^<a[\s>]/i.test(tag)) {
      const name = attr(tag, 'name');
      if (name) ids.add(name);
    }
  }
  return { hrefs, ids };
}

/** Map a URL path (already without base) to the file it resolves to, or null. */
function resolveFile(dist, urlPath) {
  const rel = urlPath.replace(/^\/+/, '');
  const candidates = [];
  const bare = rel.replace(/\/+$/, '');
  if (bare === '') candidates.push('index.html');
  else candidates.push(bare, `${bare}.html`, join(bare, 'index.html'));
  for (const c of candidates) {
    const full = resolve(dist, c);
    if (full !== dist && !full.startsWith(dist + sep)) continue;
    if (existsSync(full) && statSync(full).isFile()) return full;
  }
  return null;
}

/**
 * Check a built site. Returns the list of broken links: { page, link, reason }.
 * `base` is the site's base path (e.g. "/repo/"); absolute links must start with it.
 */
export function checkSite(distDir, { base = '/' } = {}) {
  const dist = resolve(distDir);
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base += '/';
  const pages = walk(dist);
  const cache = new Map();
  const info = (file) => {
    if (!cache.has(file)) cache.set(file, parseHtml(readFileSync(file, 'utf8')));
    return cache.get(file);
  };
  const broken = [];
  for (const file of pages) {
    const page = relative(dist, file).split(sep).join('/');
    // URL path of this page, used to resolve relative links.
    let pageUrl = `${base}${page}`;
    pageUrl = pageUrl.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    for (const href of info(file).hrefs) {
      const link = href.trim();
      if (link === '' || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(link) || link.startsWith('//')) continue;
      const [noHash, ...hashParts] = link.split('#');
      const hash = hashParts.join('#');
      const pathPart = noHash.split('?')[0];
      let target = file;
      if (pathPart !== '') {
        const url = pathPart.startsWith('/') ? pathPart : posix.resolve(posix.dirname(pageUrl.endsWith('/') ? `${pageUrl}x` : pageUrl), pathPart) + (pathPart.endsWith('/') ? '/' : '');
        if (!url.startsWith(base) && url !== base.slice(0, -1)) {
          broken.push({ page, link, reason: `outside the site base ${base}` });
          continue;
        }
        const found = resolveFile(dist, decode(url.slice(base.length - 1)));
        if (!found) {
          broken.push({ page, link, reason: 'page not found' });
          continue;
        }
        target = found;
      }
      if (hash !== '' && hash !== 'top' && target.endsWith('.html') && !info(target).ids.has(decode(hash))) {
        broken.push({ page, link, reason: `anchor #${hash} not found on ${relative(dist, target).split(sep).join('/')}` });
      }
    }
  }
  return broken;
}

function main(argv) {
  let dist = '.vitepress/dist';
  let base = process.env.DOCS_BASE ?? '/agentic-software-factory/';
  const args = argv.slice();
  while (args.length) {
    const a = args.shift();
    if (a === '--base') base = args.shift() ?? base;
    else if (a.startsWith('--base=')) base = a.slice(7);
    else dist = a;
  }
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    console.error(`check-links: ${dist} is not a directory (build the site first)`);
    return 2;
  }
  const broken = checkSite(dist, { base });
  if (broken.length === 0) {
    console.log(`check-links: no broken internal links in ${dist}`);
    return 0;
  }
  console.error(`check-links: ${broken.length} broken internal link(s) in ${dist}:`);
  for (const b of broken) console.error(`  ${b.page}: ${b.link} (${b.reason})`);
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
