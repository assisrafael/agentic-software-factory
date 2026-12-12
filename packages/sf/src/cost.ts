// `dispatch.mjs cost [<task>|--project <id>]`: tokens and dollars of agent runs, from events.jsonl.

import { WITH_GARDENER, listProjects, taskStore } from './lib.ts';
import { projectSpend, spendBySubject, usd, type Spend } from './budget.ts';

const k = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
const line = (label: string, s: Spend): string =>
  `${label.padEnd(44)} ${String(s.runs).padStart(4)} runs  ${k(s.tokensIn).padStart(7)} in / ${k(s.tokensOut).padStart(7)} out  ${usd(s.usd).padStart(9)}`;
const zero = (): Spend => ({ tokens: 0, tokensIn: 0, tokensOut: 0, usd: 0, runs: 0 });

export function costReport(args: string[]): string {
  const by = spendBySubject();
  const out: string[] = [];
  const total = zero();
  const addTo = (s: Spend): void => {
    total.tokens += s.tokens;
    total.tokensIn += s.tokensIn;
    total.tokensOut += s.tokensOut;
    total.usd += s.usd;
    total.runs += s.runs;
  };
  const pi = args.indexOf('--project');
  if (pi >= 0) {
    const id = args[pi + 1];
    const p = listProjects().find((x) => x.id === id || x.name === id);
    if (!id || !p) throw new Error(`usage: dispatch.mjs cost --project <id> (no project ${id ?? ''})`);
    for (const t of taskStore.list(WITH_GARDENER).filter((t) => t.project?.id === p.id)) {
      const s = by.get(t.name);
      if (!s) continue;
      out.push(line(t.name, s));
      addTo(s);
    }
    const planner = by.get(p.name);
    if (planner) {
      out.push(line(`${p.name} (planner)`, planner));
      addTo(planner);
    }
    out.push(line(`total ${p.id}`, total));
    return out.join('\n');
  }
  if (args[0]) {
    const s = by.get(args[0]);
    if (!s) throw new Error(`no agent runs recorded for ${args[0]}`);
    return line(args[0], s);
  }
  for (const [id, s] of [...projectSpend()].sort()) {
    out.push(line(id, s));
    addTo(s);
  }
  const owned = new Set(
    taskStore
      .list(WITH_GARDENER)
      .filter((t) => t.project)
      .map((t) => t.name),
  );
  const projectNames = new Set(listProjects().map((p) => p.name));
  for (const [subject, s] of by)
    if (!owned.has(subject) && !projectNames.has(subject)) {
      out.push(line(`${subject} (ad hoc)`, s));
      addTo(s);
    }
  out.push(line('total', total));
  return out.join('\n');
}
