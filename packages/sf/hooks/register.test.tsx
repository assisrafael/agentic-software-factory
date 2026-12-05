import { expect, test } from 'claude-code/testing';

const OVERLAY = {
  plugin: 'sf',
  component: 'Pane',
  requestId: 'task-view',
  surface: 'terminal',
  props: {
    title: 'SF-0001-x',
    isFocused: true,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
  },
} as const;
const SIDEBAR = { ...OVERLAY, requestId: 'dispatcher-status', props: { ...OVERLAY.props, bodyColumns: 46 } } as const;

const DETAIL = {
  kind: 'task',
  name: 'SF-0001-x',
  title: 'Do the thing',
  project: 'SF',
  frontmatter: {
    status: 'review',
    review_verdict: 'approved',
    branch: 'task/SF-0001-x',
    pr: 'https://example.test/pr/1',
  },
  body: '## Goal\nShip it.\n',
  updated: 1,
};
const VIEW = {
  state: 'ok',
  counts: { total: 1, doing: 0, review: 1, blocked: 0, todo: 0, done: 0, cancelled: 0 },
  agents: { total: 0, builders: 0, reviewers: 0, scouts: 0, resolvers: 0, planners: 0 },
  projects: [],
  attention: [],
  notes: [],
  logTail: [],
  limits: [],
  rows: [
    {
      name: 'SF-0001-x',
      project: 'SF',
      status: 'review',
      stage: 'review',
      assignee: 'agent',
      info: 'waiting',
      stats: '',
    },
  ],
};

// The engine's side of the mod: env lookups, view.mjs answers, panes.
function engine(
  on: (name: string, fn: (...a: never[]) => unknown) => void,
  detail: () => unknown,
  opened: string[],
  closed: string[] = [],
  view: unknown = VIEW,
) {
  const o = on as (name: string, fn: (...a: any[]) => unknown) => void;
  o('process.run', (_: unknown, e: { argv: string[] }) => {
    const a = e.argv;
    if (a[0] === 'printenv')
      return { value: { exitCode: 0, stdout: a[1] === 'FACTORY_CONTROL' ? '/f' : '/p', stderr: '' } };
    const cmd = a.slice(a.indexOf('node') + 2);
    const out = cmd[0] === 'json' ? view : detail();
    return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '' } };
  });
  o('fs.exists', () => ({ value: true }));
  o('session.usage', () => ({ value: { rateLimits: [] } }));
  o('ui.open', (_: unknown, e: { id: string }) => {
    opened.push(e.id);
    return { value: { isPlaced: true } };
  });
  o('ui.close', (_: unknown, e: { id: string }) => {
    closed.push(e.id);
    return { value: undefined };
  });
  o('clock.every', () => ({ value: () => {} }));
  o('command.register', () => ({ value: { command: 'dispatcher-status' } }));
  o('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }));
}

const start = ($: any) => $.session.start({ cwd: '/f', surface: 'terminal', isInteractive: true });

test('a click on a task row opens the overlay with the fetched content, the X closes it', async ($, on) => {
  const opened: string[] = [];
  const closed: string[] = [];
  engine(on, () => DETAIL, opened, closed);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  expect(opened).toContain('task-view');

  const ui = await $.ui.mount(OVERLAY);
  expect((await ui.find({ type: 'Text', text: /Do the thing/ }))?.text).toBe('Do the thing');
  expect(
    await ui.find({ type: 'Text', text: /status review · project SF · review approved · branch task\/SF-0001-x · PR/ }),
  ).toBeDefined();
  expect((await ui.find({ type: 'Markdown' }))?.props.text).toContain('Ship it.');
  await ui.press({ key: 'close' });
  expect(closed).toContain('task-view');
  await ui.unmount();
  await side.unmount();
});

test('an error from the view is shown', async ($, on) => {
  engine(on, () => ({ error: 'no task "SF-0001-x"' }), []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: /no task "SF-0001-x"/ })).toBeDefined();
  await ui.unmount();
  await side.unmount();
});

test('an item that disappears is said so, not failed', async ($, on) => {
  let gone = false;
  engine(on, () => (gone ? { error: 'no task "SF-0001-x"' } : DETAIL), []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  gone = true;
  // the sidebar's poll, run here by its command
  await $.command.run({ command: 'dispatcher-status', args: '' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: /no longer exists/ })).toBeDefined();
  expect((await ui.find({ type: 'Markdown' }))?.props.text).toContain('Ship it.');
  await ui.unmount();
  await side.unmount();
});

test('plan-usage reset countdowns switch to days from 24 hours', async ($, on) => {
  engine(on, () => DETAIL, []);
  const H = 3600_000;
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const limits = [
    { kind: 'five_hour', percentUsed: 10, resetsAt: at(4 * H + 52 * 60_000 + 30_000) },
    { kind: 'seven_day', percentUsed: 20, resetsAt: at(24 * H + 30_000) },
    { kind: 'spend_limit', percentUsed: 30, resetsAt: at(115 * H + 2 * 60_000 + 30_000) },
  ];
  (on as (n: string, f: () => unknown) => void)('session.usage', () => ({ value: { rateLimits: limits } }));
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /↻4h52m/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /↻1d0h/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /↻4d19h/ })).toBeDefined();
  await side.unmount();
});

test('log lines show [time-or-date task-id] with short PR links and a task button', async ($, on) => {
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  const today = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const y = new Date(d.getTime() - 86_400_000);
  const yday = `${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  const yfull = `${y.getFullYear()}-${yday}`;
  const opened: string[] = [];
  const closed: string[] = [];
  const view = {
    ...VIEW,
    rows: [
      ...VIEW.rows,
      { ...VIEW.rows[0], name: 'FHD-0041-quality-report-count-only-gating-workflows-and-m', project: 'FHD' },
      { ...VIEW.rows[0], name: 'T00003-adhoc', project: '' },
      { ...VIEW.rows[0], name: 'old-adhoc-name', project: '' },
    ],
    logTail: [
      `[${today} 10:45] FHD-0041-quality-report-count-only-gating-workflows-and-m: CI on PR https://github.com/o/r/pull/159 waits`,
      `[${yfull} 09:00] T00003-adhoc: yesterday`,
      `[${today} 10:46] old-adhoc-name: old`,
      `[${today} 10:47] dispatcher started`,
    ],
  };
  engine(on, () => DETAIL, opened, closed, view);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const texts = async (re: RegExp) => (await side.find({ type: 'Text', text: re }))?.text;
  expect(await texts(/PR #159 waits/)).toContain('PR #159');
  expect(await texts(/^\[10:45 $/)).toBe('[10:45 ');
  expect(await texts(/^\[(\d{2}-\d{2}|\d{4}-\d{2}-\d{2}) $/)).toBeDefined();
  expect(await texts(/^\] yesterday$/)).toBeDefined();
  expect(await texts(/^\[10:47$/)).toBeDefined();
  expect(await texts(/^\] dispatcher started$/)).toBeDefined();
  await side.press({ key: `log:0:${view.rows[1].name}` });
  expect(opened).toContain('task-view');
  await side.unmount();
});
