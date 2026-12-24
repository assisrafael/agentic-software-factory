// `dispatch.mjs init [folder]`: scaffold a factory folder. Non-interactive, idempotent, never overwrites.
import fs from 'node:fs';
import path from 'node:path';
import { cloneRepo, loadConfig, FORMAT_VERSION } from '@software-factory/core';
import { forgejoGitEnv } from './forge/git-auth.ts';

export const GITIGNORE_LINES = ['.repos/', '.worktrees/', '.dispatcher/'];

// $FACTORY_WORKSPACE, else the nearest folder holding `.repos/` walking up from the factory folder, else the folder itself.
function workspaceFor(folder: string, env: Record<string, string | undefined>): string {
  if (env.FACTORY_WORKSPACE) return path.resolve(env.FACTORY_WORKSPACE);
  for (let d = folder; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.repos'))) return d;
    if (path.dirname(d) === d) return folder;
  }
}

/** Creates what is missing and returns one line per thing created (empty when there is nothing to do). */
export function initFactory(
  folder: string,
  pluginRoot: string,
  env: Record<string, string | undefined> = process.env,
  repos: string[] = [],
): string[] {
  folder = path.resolve(folder);
  const workspace = workspaceFor(folder, env);
  const rel = (p: string) => path.relative(process.cwd(), p) || '.';
  const done: string[] = [];
  const dir = (p: string) => {
    if (fs.existsSync(p)) return;
    fs.mkdirSync(p, { recursive: true });
    done.push(`created ${rel(p)}/`);
  };
  const file = (p: string, content: () => string) => {
    if (fs.existsSync(p)) return;
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content(), { mode: 0o644 });
    done.push(`created ${rel(p)}`);
  };
  const template = (name: string) => () => fs.readFileSync(path.join(pluginRoot, name), 'utf8');

  dir(folder);
  file(path.join(folder, 'config.yml'), template('config.example.yml'));
  dir(path.join(folder, 'projects'));
  dir(path.join(folder, 'tasks'));
  file(path.join(folder, 'RULES.md'), template('templates/RULES.md'));
  file(path.join(folder, '.factory-version'), () => `${FORMAT_VERSION}\n`);
  dir(path.join(workspace, '.repos'));
  // a new factory declares no Forgejo host yet: the error says to declare it in its config.yml and run init again
  const configFile = path.join(folder, 'config.yml');
  const { forgejo } = loadConfig(configFile).forge;
  const clone = { forgejo, configFile: `${configFile}, then run init again`, env: forgejoGitEnv(env, forgejo) };
  for (const url of repos) {
    const r = cloneRepo(url, workspace, clone);
    if (r.cloned) done.push(`cloned ${url} into ${rel(r.path)}`);
  }

  const gi = path.join(workspace, '.gitignore');
  const have = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  const present = new Set(have.split(/\r?\n/).map((l) => l.trim().replace(/^\//, '')));
  const missing = GITIGNORE_LINES.filter((l) => !present.has(l) && !present.has(l.replace(/\/$/, '')));
  if (missing.length) {
    const sep = have && !have.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(gi, `${have}${sep}${missing.join('\n')}\n`);
    done.push(`${have ? 'updated' : 'created'} ${rel(gi)} (${missing.join(', ')})`);
  }
  return done;
}
