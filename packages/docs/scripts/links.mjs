// Rewrites relative markdown links in text copied from a README, so they work on the site.
import { posix } from 'node:path';

export const REPO_URL = 'https://github.com/assisrafael/agentic-software-factory/blob/main/';

// Repo file -> site path, for the files that have a generated page.
export const PAGES = {
  'README.md': '/getting-started',
  'packages/sf/README.md': '/concepts/rules',
  'docs/AUDITOR.md': '/concepts/auditor',
  'packages/sf/config.example.yml': '/config',
};

// `fromDir` is the repo-relative directory of the README the text came from ('' for the root).
// Code spans and fenced code are left alone, as are absolute URLs, #anchors and mailto: links.
export function rewriteLinks(md, fromDir, pages = PAGES) {
  let fence = false;
  return md
    .split('\n')
    .map((line) => {
      if (line.startsWith('```')) fence = !fence;
      if (fence || line.startsWith('```')) return line;
      return line.replace(/(`[^`\n]*`)|\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (m, code, target, title) => {
        if (code !== undefined) return m;
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(target)) return m;
        const [path, hash = ''] = target.split(/(?=#)/);
        const repoPath = posix.normalize(posix.join(fromDir, path));
        const page = pages[repoPath];
        const url = page ? page + hash : REPO_URL + repoPath + hash;
        return `](${url}${title})`;
      });
    })
    .join('\n');
}
