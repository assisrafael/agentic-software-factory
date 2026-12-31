// `sf-auditor <verb> [flags]`: the auditor's CLI over the shared agent library (agent-cli.ts).
import fs from 'node:fs';
import { runAgentCli } from './agent-cli.ts';

const r = runAgentCli(['auditor', ...process.argv.slice(2)], {
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
});
(r.code ? process.stderr : process.stdout).write(r.out);
process.exitCode = r.code;
