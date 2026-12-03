// A tiny argument parser shared by the report commands.
import { locateFactory } from '@software-factory/core';

export interface FlagSpec {
  /** Name without the dashes, e.g. `window-days`. */
  name: string;
  description: string;
  /** `boolean` flags take no value; the others take the next argument. */
  type: 'boolean' | 'string' | 'number';
  default?: boolean | string | number;
}

export interface ParsedArgs {
  json: boolean;
  help: boolean;
  factory: string;
  /** Command-specific flags by name; unset flags without a default are absent. */
  flags: Record<string, boolean | string | number>;
  /** Arguments that are not flags. */
  positionals: string[];
}

export class ArgError extends Error {}

export interface ParseOptions {
  /** Folder of the running bundle, used to resolve the default factory. */
  bundleDir: string;
  env?: Record<string, string | undefined>;
  cwd?: string;
}

const common: FlagSpec[] = [
  { name: 'json', description: 'print the report as JSON', type: 'boolean' },
  { name: 'help', description: 'show this help', type: 'boolean' },
  {
    name: 'factory',
    description: 'factory folder (default: $FACTORY_CONTROL, else the resolved factory folder)',
    type: 'string',
  },
];

export function parseArgs(argv: string[], specs: FlagSpec[], o: ParseOptions): ParsedArgs {
  const all = [...common, ...specs];
  const flags: Record<string, boolean | string | number> = {};
  for (const s of specs) if (s.default !== undefined) flags[s.name] = s.default;
  const positionals: string[] = [];
  let json = false;
  let help = false;
  let factory: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const spec = all.find((s) => s.name === name);
    if (!spec) throw new ArgError(`unknown flag: --${name}`);
    let value: string | undefined = eq === -1 ? undefined : arg.slice(eq + 1);
    if (spec.type === 'boolean') {
      if (value !== undefined) throw new ArgError(`--${name} takes no value`);
    } else if (value === undefined) {
      value = argv[++i];
      if (value === undefined) throw new ArgError(`--${name} needs a value`);
    }
    let parsed: boolean | string | number = true;
    if (spec.type === 'string') parsed = value!;
    if (spec.type === 'number') {
      parsed = Number(value);
      if (value!.trim() === '' || !Number.isFinite(parsed))
        throw new ArgError(`--${name} needs a number, got "${value}"`);
    }
    if (name === 'json') json = true;
    else if (name === 'help') help = true;
    else if (name === 'factory') factory = parsed as string;
    else flags[name] = parsed;
  }

  return {
    json,
    help,
    factory: factory ? factory : locateFactory({ bundleDir: o.bundleDir, env: o.env, cwd: o.cwd }),
    flags,
    positionals,
  };
}

export function helpText(command: string, summary: string, specs: FlagSpec[]): string {
  const rows = [...common, ...specs].map((s) => {
    const arg = s.type === 'boolean' ? '' : s.type === 'number' ? ' <n>' : ' <value>';
    const def = s.default === undefined ? '' : ` (default: ${s.default})`;
    return [`  --${s.name}${arg}`, `${s.description}${def}`] as const;
  });
  const width = Math.max(...rows.map(([a]) => a.length));
  return [
    `Usage: ${command} [flags]`,
    '',
    summary,
    '',
    'Flags:',
    ...rows.map(([a, d]) => `${a.padEnd(width)}  ${d}`),
    '',
  ].join('\n');
}
