import { defineConfig } from 'vitepress';

// The base path is the repo name, since Pages serves a project site at /<repo>/.
export default defineConfig({
  title: 'Agentic Software Factory',
  description: 'A pool of markdown tasks built by background Claude agents.',
  base: process.env.DOCS_BASE ?? '/agentic-software-factory/',
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: 'Getting started', link: '/getting-started' },
      { text: 'Concepts', link: '/concepts' },
      { text: 'Commands', link: '/commands' },
      { text: 'Config reference', link: '/config' },
    ],
    sidebar: [
      { text: 'Getting started', link: '/getting-started' },
      { text: 'Concepts', link: '/concepts' },
      { text: 'Commands', link: '/commands' },
      { text: 'Config reference', link: '/config' },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/assisrafael/agentic-software-factory' }],
  },
});
