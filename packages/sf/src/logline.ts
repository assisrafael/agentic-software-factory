// Display-only shortening of a dispatcher.log line for the sidebar and watch.mjs:
// `[<time-or-date> <task-id>] <message>`. dispatcher.log itself is unchanged.
// hooks/register.tsx carries a copy of this logic (the mod is standalone); keep them in step.
export type LogParts = { stamp: string; id: string; name: string; text: string };

const TASK_ID = /^(?:[A-Z][A-Z0-9]*-\d+|T\d+)(?=-|$)/;
const PR_URL =
  /(?:\bPR )?(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull|https?:\/\/[^\s/]+(?:\/(?!api\/v1\/)[^\s/]+){2,}\/pulls)\/(\d+)\S*/g;

/** `today` is a local `YYYY-MM-DD`. `names` are the task names of the view's rows. */
export function logParts(line: string, names: string[], today: string): LogParts {
  const m = /^\[(\d{4})-(\d\d-\d\d)(?: (\d\d:\d\d)(?::\d\d)?)?\] ?(.*)$/.exec(line);
  if (!m) return { stamp: '', id: '', name: '', text: line.replace(PR_URL, 'PR #$1') };
  const [, year = '', md = '', hm = '', rest = ''] = m;
  const date = `${year}-${md}`;
  const stamp = date === today && hm ? hm : year === today.slice(0, 4) ? md : date;
  let text = rest;
  let id = '';
  let name = '';
  const t = /^([A-Za-z0-9][\w.-]*): (.*)$/.exec(rest);
  const tok = t?.[1] ?? '';
  if (t) {
    const full = names.find((n) => n === tok) ?? names.find((n) => n.startsWith(tok));
    const idm = TASK_ID.exec(tok);
    if (full || idm) {
      name = full ?? '';
      id = idm ? idm[0] : (full ?? tok);
      text = t[2] ?? '';
    }
  }
  return { stamp, id, name, text: text.replace(PR_URL, 'PR #$1') };
}

export const logLine = (p: LogParts): string => `[${p.stamp}${p.id ? ` ${p.id}` : ''}] ${p.text}`;

export const localDate = (now = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
