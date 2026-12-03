// `sf-planner <verb> [flags]`: the planner's CLI (planner-cli.ts): `task add`, `log`, `assumption`.
import fs from 'node:fs';
import { runPlannerCli } from './planner-cli.ts';

const r = runPlannerCli(process.argv.slice(2), {
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
});
(r.code ? process.stderr : process.stdout).write(r.out);
process.exitCode = r.code;
