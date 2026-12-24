// Where things live: the plugin root, the factory folder and the workspace root.
import fs from 'node:fs';
import path from 'node:path';

export interface Locations {
  /** The `sf` plugin folder (rules, engine). */
  pluginRoot: string;
  /** The factory folder: config.yml, projects/, tasks/, .dispatcher/. */
  factory: string;
  /** The folder holding `.repos/`, or null when there is none. */
  workspaceRoot: string | null;
}

export interface LocateOptions {
  env?: Record<string, string | undefined>;
  cwd?: string;
  /** Folder of the running bundle (dist/ or src/ of the plugin); the plugin root is its parent. */
  bundleDir: string;
}

const isFactoryFolder = (d: string) =>
  fs.existsSync(path.join(d, 'config.yml')) && fs.existsSync(path.join(d, 'projects'));

export function locatePluginRoot(o: LocateOptions): string {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path.resolve(env.CLAUDE_PLUGIN_ROOT) : path.resolve(o.bundleDir, '..');
}

// $FACTORY_CONTROL, else the current folder if it is a factory folder, else a sibling `factory-control/` of the plugin,
// else the monorepo's `examples/factory/`, else the plugin root (the old single-folder layout).
export function locateFactory(o: LocateOptions): string {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path.join(root, '..', 'factory-control');
  if (fs.existsSync(sibling)) return path.resolve(sibling);
  const sample = path.join(root, '..', '..', 'examples', 'factory');
  if (fs.existsSync(sample)) return path.resolve(sample);
  return root;
}

// $FACTORY_WORKSPACE, else the nearest folder holding `.repos/` walking up from the factory folder (itself included).
export function locateWorkspace(factory: string, env: Record<string, string | undefined> = process.env): string | null {
  if (env.FACTORY_WORKSPACE) return path.resolve(env.FACTORY_WORKSPACE);
  for (let d = path.resolve(factory); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.repos'))) return d;
    if (path.dirname(d) === d) return null;
  }
}

export function locate(o: LocateOptions): Locations {
  const factory = locateFactory(o);
  return { pluginRoot: locatePluginRoot(o), factory, workspaceRoot: locateWorkspace(factory, o.env) };
}
