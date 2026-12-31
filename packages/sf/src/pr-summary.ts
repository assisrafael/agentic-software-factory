// The builder's `result` summary for a task with a `repo:`: three sections that the engine puts, with the Goal,
// the assumptions and the task line, into the pull request body (agents/publish.ts `prText`).

export const SUMMARY_SECTIONS = ['What changed', 'How it was checked', 'Notes for the reviewer'] as const;
const REQUIRED = ['What changed', 'How it was checked'];

export const SUMMARY_FORMAT =
  'a summary for a task with a repo has the sections "## What changed" (a few bullets), "## How it was checked" ' +
  '(the commands run and their results, and anything not run) and optionally "## Notes for the reviewer", in this order, ' +
  'with no text before the first heading; give it with `--summary -` on stdin';

export type ParsedSummary = Partial<Record<(typeof SUMMARY_SECTIONS)[number], string>>;

/** Splits a summary into its sections; the error string states what is wrong and the expected format. */
export function parseSummary(text: string): { ok: ParsedSummary } | { error: string } {
  const out: Record<string, string> = {};
  let key: string | null = null;
  let last = -1;
  const fail = (why: string) => ({ error: `${why}; ${SUMMARY_FORMAT}` });
  for (const line of text.split('\n')) {
    const h = /^#{2,3}[ \t]+(.*?)[ \t]*$/.exec(line);
    if (h) {
      const i = (SUMMARY_SECTIONS as readonly string[]).indexOf(h[1] as string);
      if (i < 0) return fail(`unknown heading "## ${h[1]}"`);
      if (i <= last) return fail(`heading "## ${h[1]}" is repeated or out of order`);
      last = i;
      key = h[1] as string;
      out[key] = '';
    } else if (key) out[key] += `${line}\n`;
    else if (line.trim()) return fail(`text before the first heading: "${line.trim().slice(0, 40)}"`);
  }
  for (const r of REQUIRED) {
    if (!(r in out)) return fail(`missing section "## ${r}"`);
    if (!out[r]?.trim()) return fail(`section "## ${r}" is empty`);
  }
  return { ok: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.trim()])) as ParsedSummary };
}

/** Stored under the task's `## Result`, the headings are one level down so they do not split the task file's sections. */
export const nestHeadings = (text: string): string => text.replace(/^## /gm, '### ');
