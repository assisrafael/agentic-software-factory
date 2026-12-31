// `agent.mjs <role> <verb> [flags]`: the generic agent CLI over agent-cli.ts. Role CLIs are thin
// wrappers that fix the role; this one takes it as the first argument.
import fs from 'node:fs';
import { runAgentCli } from './agent-cli.ts';

const r = runAgentCli(process.argv.slice(2), { env: process.env, stdin: () => fs.readFileSync(0, 'utf8') });
(r.code ? process.stderr : process.stdout).write(r.out);
process.exitCode = r.code;
