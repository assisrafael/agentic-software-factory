// Generates the docs pages from the repo's READMEs, command files and config template,
// so the site never holds a hand-copied version. Output files are gitignored.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewriteLinks } from './links.mjs';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(docs, '..', '..');
const sf = join(root, 'packages', 'sf');
const read = (p) => readFileSync(p, 'utf8');
const write = (name, text) => {
  mkdirSync(dirname(join(docs, name)), { recursive: true });
  writeFileSync(join(docs, name), text);
};

// Markdown in the READMEs may hold `<...>` placeholders outside code, which Vue would parse as tags.
const safe = (md) => md.replace(/(`[^`\n]*`)|<(?!\/?(?:br|a|img|details|summary|kbd|sup|sub)\b)([^>\n]*)>/g, (m, code) => code ?? `\\<${m.slice(1)}`);

// Split a markdown file into its `## ` sections (heading -> body), ignoring fenced code.
function sections(md) {
  const out = new Map();
  let name = null;
  let fence = false;
  for (const line of md.split('\n')) {
    if (line.startsWith('```')) fence = !fence;
    const h = !fence && /^## (.+)$/.exec(line);
    if (h) {
      name = h[1].trim();
      out.set(name, []);
    } else if (name) out.get(name).push(line);
  }
  return out;
}
const pick = (secs, names) =>
  names
    .filter((n) => secs.has(n))
    .map((n) => `## ${n}\n${secs.get(n).join('\n').replace(/^#{3,} /gm, (h) => h.slice(1))}`)
    .join('\n');

const rootReadme = rewriteLinks(read(join(root, 'README.md')), '');
const sfReadme = rewriteLinks(read(join(sf, 'README.md')), 'packages/sf');
const sfSecs = sections(sfReadme);

// Getting started: the root README without its title line (it holds the quick start).
write('getting-started.md', safe(`# Getting started\n\n${rootReadme.replace(/^# .*\n/, '')}`));

// Rules reference, under Concepts: the sections of the plugin README that explain how the factory works.
write(
  'concepts/rules.md',
  safe(
    `# Rules reference\n\nGenerated from the plugin's \`README.md\`, which holds the rules.\n\n${pick(sfSecs, [
      'Task file format',
      'Human tasks',
      'Statuses',
      'Projects',
      'The dispatcher',
      'The reviewer',
      'Estimate',
      'Merging',
      'Self-healing',
      'Forgejo repositories',
      'Ambiguity and blocking',
      'Rules for agents',
    ])}`,
  ),
);

// Auditor page, under Concepts: the user guide section of the plugin README, then the design note.
const auditorDesign = rewriteLinks(read(join(root, 'docs', 'AUDITOR.md')), 'docs')
  .replace(/^# .*\n/, '')
  .replace(/^## /gm, '### ');
write(
  'concepts/auditor.md',
  safe(
    `# The auditor\n\nGenerated from the plugin's \`README.md\` and \`docs/AUDITOR.md\`.\n\n${pick(sfSecs, ['Audit tasks and the auditor'])}\n## Design note\n${auditorDesign}`,
  ),
);

// Commands: one entry per file in packages/sf/commands, named like the plugin names it (sf:group:name).
const files = [];
(function walk(dir, prefix) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isDirectory()) walk(join(dir, e.name), [...prefix, e.name]);
    else if (e.name.endsWith('.md')) files.push({ path: join(dir, e.name), name: ['sf', ...prefix, e.name.slice(0, -3)].join(':') });
  }
})(join(sf, 'commands'), []);
const rows = files.map(({ path, name }) => {
  const fm = /^---\n([\s\S]*?)\n---/.exec(read(path))?.[1] ?? '';
  const desc = /^description:\s*(.*)$/m.exec(fm)?.[1].replace(/^["']|["']$/g, '') ?? '';
  return `| \`/${name}\` | ${desc.replace(/\\/g, '\\\\').replace(/\|/g, '\\|')} |`;
});
write('commands.md', safe(`# Commands\n\nGenerated from \`packages/sf/commands/\`.\n\n| Command | What it does |\n|---|---|\n${rows.join('\n')}\n`));

// Config reference: the documented template itself.
write(
  'config.md',
  `# Config reference\n\nGenerated from \`packages/sf/config.example.yml\`. Copy it to the factory folder as \`config.yml\`; a missing key falls back to the default shown.\n\n\`\`\`yaml\n${read(join(sf, 'config.example.yml')).trimEnd()}\n\`\`\`\n`,
);
