// One table of the dispatcher's commands: the usage text and the header comment of dispatch.ts come from it.

export const COMMANDS: { name: string; usage: string; doc: string }[] = [
  { name: 'run', usage: 'run', doc: 'the dispatcher loop' },
  { name: 'once', usage: 'once', doc: 'one scheduling pass' },
  { name: 'dry-run', usage: 'dry-run', doc: 'what a pass would do, changing nothing' },
  {
    name: 'status',
    usage: 'status [--open] [--json] [--summary] [--project <id>]',
    doc: 'dispatcher state and tasks; --open hides done and cancelled',
  },
  { name: 'start', usage: 'start', doc: 'start the dispatcher detached; returns at once' },
  { name: 'stop', usage: 'stop', doc: 'stop the dispatcher' },
  { name: 'restart', usage: 'restart [--wait <s>]', doc: 'stop, wait, start, confirm by heartbeat' },
  {
    name: 'update-plugin',
    usage: 'update-plugin [--dry-run] [--wait <s>]',
    doc: 'replace the installed plugin with the marketplace commit (pause, reinstall, restart)',
  },
  { name: 'init', usage: 'init [folder] [--repo <url>]...', doc: 'scaffold a factory folder' },
  {
    name: 'migrate',
    usage: 'migrate [--dry-run] [--add-missing-keys]',
    doc: 'upgrade the factory folder to the current format',
  },
  { name: 'doctor', usage: 'doctor [--json]', doc: 'check tools, credentials, config and dispatcher state' },
  { name: 'lint', usage: 'lint [--json]', doc: 'check projects and tasks against the field registry' },
  { name: 'graph', usage: 'graph [--json|--dot]', doc: 'the projects/tasks/repos/PRs/files graph' },
  { name: 'repo', usage: 'repo clone <url|name>', doc: 'clone a repo into .repos/' },
  { name: 'prune', usage: 'prune [--dry-run]', doc: 'remove old logs of finished tasks' },
  { name: 'gc', usage: 'gc [--dry-run]', doc: "remove finished tasks' leftovers" },
  { name: 'pair', usage: 'pair', doc: 'write the one-time connection file for the control app' },
  { name: 'cancel', usage: 'cancel <task>', doc: 'cancel a task' },
  { name: 'task', usage: 'task <done|add|set|review|push|merge|show|logs|retry> ...', doc: 'task actions' },
  { name: 'history', usage: 'history <task>', doc: 'timeline of a task' },
  { name: 'trace', usage: 'trace <task> [--json]', doc: 'requirement to merge chain' },
  { name: 'cost', usage: 'cost [<task>|--project <id>]', doc: 'tokens and dollars of agent runs' },
  { name: 'eta', usage: 'eta [--project <id>] [--json]', doc: 'time and cost estimate of the pending work' },
  { name: 'resolve', usage: 'resolve <task>', doc: "bring the base branch into a task's branch now" },
  { name: 'project', usage: 'project [list | new|draft|pause|resume|done|cancel|approve ...]', doc: 'projects' },
  {
    name: 'idea',
    usage: 'idea <add|list|show|set|park|drop|reopen> ...',
    doc: 'ideas: create and manage idea files',
  },
];

export const usageLine = (): string => `usage: dispatch.mjs [${COMMANDS.map((c) => c.name).join('|')}]`;
