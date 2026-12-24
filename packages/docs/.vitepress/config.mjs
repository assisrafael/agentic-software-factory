import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';

// One sidebar entry per page in guides/ (except the index), titled by its first heading,
// so a new guide needs no config edit.
const guidesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'guides');
const guides = readdirSync(guidesDir)
  .filter((f) => f.endsWith('.md') && f !== 'index.md')
  .sort()
  .map((f) => {
    const slug = f.slice(0, -3);
    const title = /^# (.+)$/m.exec(readFileSync(join(guidesDir, f), 'utf8'))?.[1].trim() ?? slug;
    return { text: title, link: `/guides/${slug}` };
  });

// The base path is the repo name, since Pages serves a project site at /<repo>/.
export default defineConfig({
  title: 'Agentic Software Factory',
  description: 'A pool of markdown tasks built by background Claude agents.',
  base: process.env.DOCS_BASE ?? '/agentic-software-factory/',
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: 'Tutorial', link: '/tutorial' },
      { text: 'How-to guides', link: '/guides/' },
      { text: 'Concepts', link: '/concepts/' },
      {
        text: 'Reference',
        items: [
          { text: 'Commands', link: '/commands' },
          { text: 'Config', link: '/config' },
        ],
      },
    ],
    sidebar: [
      {
        text: 'Tutorial',
        items: [
          { text: 'Tutorial', link: '/tutorial' },
          { text: 'Getting started', link: '/getting-started' },
        ],
      },
      { text: 'How-to guides', items: [{ text: 'Overview', link: '/guides/' }, ...guides] },
      {
        text: 'Concepts',
        items: [
          { text: 'Overview', link: '/concepts/' },
          { text: 'Rules reference', link: '/concepts/rules' },
          { text: 'The auditor', link: '/concepts/auditor' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Commands', link: '/commands' },
          { text: 'Config', link: '/config' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/assisrafael/agentic-software-factory' }],
  },
});
