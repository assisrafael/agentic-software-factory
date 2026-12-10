import { expect, test } from 'claude-code/testing';
import {
  boxLine,
  colourParts,
  overviewRooms,
  partsText,
  sectionParts,
  statusLine,
  statusParts,
  taskBar,
} from './shared.ts';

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
const VIEW: Record<string, unknown> = {
  state: 'ok',
  running: true,
  heartbeatAge: 5,
  at: Date.now() + 3_600_000, // never older than the stale-reading threshold
  paused: false,
  counts: { total: 1, doing: 0, review: 1, blocked: 0, todo: 0, done: 0, cancelled: 0 },
  agents: { total: 0, builders: 0, reviewers: 0, scouts: 0, resolvers: 0, planners: 0 },
  projects: [
    {
      id: 'OPEN',
      name: 'Open',
      status: 'active',
      priority: 'medium',
      planning: '',
      workSeconds: 0,
      counts: { total: 2, doing: 0, review: 1, blocked: 0, todo: 0, done: 1, cancelled: 0 },
    },
    {
      id: 'OLD',
      name: 'Old',
      status: 'done',
      priority: 'medium',
      planning: '',
      workSeconds: 600,
      counts: { total: 3, doing: 0, review: 0, blocked: 0, todo: 0, done: 3, cancelled: 0 },
    },
  ],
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

const HELD = (queued: boolean) => ({
  task: 'SF-0001-x',
  project: 'SF',
  pr: 'https://example.test/pr/1',
  ci: 'success',
  verdict: 'approved',
  why: 'protected path',
  queued,
});
const actions: string[] = [];
let refuseMerge = false;
let queued = false;
const toasts: string[] = [];
const statuses: (string | undefined)[] = [];
const invalidations: string[] = [];
let eventsText = '';
let REFUSAL = 'Open has a live agent';
let ANSWER = ''; // when set, project-action answers with it instead of the refusal
// What the engine's session.usage answers; a test sets it before start().
let usageLimits: { kind: string; percentUsed: number; resetsAt: string }[] = [];

// The engine's side of the mod: env lookups, view.mjs answers, panes.
// A test's look at every process the mod runs; it may delay the answer.
let runSpy: ((argv: string[]) => Promise<void> | void) | null = null;
const filled: string[] = [];
function engine(
  on: (name: string, fn: (...a: never[]) => unknown) => void,
  detail: () => unknown,
  opened: string[],
  closed: string[] = [],
  view: unknown = VIEW,
) {
  const o = on as (name: string, fn: (...a: any[]) => unknown) => void;
  usageLimits = [];
  o('process.run', async (_: unknown, e: { argv: string[] }) => {
    const a = e.argv;
    await runSpy?.(a);
    if (a[0] === 'printenv')
      return { value: { exitCode: 0, stdout: a[1] === 'FACTORY_CONTROL' ? '/f' : '/p', stderr: '' } };
    if (a[0] === 'tail') return { value: { exitCode: 0, stdout: eventsText, stderr: '' } };
    const cmd = a.slice(a.indexOf('node') + 2);
    if (['pause', 'resume', 'start', 'stop'].includes(cmd[0] ?? '')) {
      actions.push(cmd[0] as string);
      return { value: { exitCode: 0, stdout: JSON.stringify({ message: 'ok' }), stderr: '' } };
    }
    if (cmd[0] === 'done') {
      actions.push(`done ${cmd[1]}`);
      return { value: { exitCode: 0, stdout: JSON.stringify({ message: 'marked done' }), stderr: '' } };
    }
    if (cmd[0] === 'merge') {
      actions.push(`merge ${cmd[1]}`);
      if (refuseMerge)
        return { value: { exitCode: 0, stdout: JSON.stringify({ message: 'CI is failing' }), stderr: '' } };
      queued = true;
      return { value: { exitCode: 0, stdout: JSON.stringify({ message: 'merge queued' }), stderr: '' } };
    }
    if (cmd[0] === 'project-action') {
      actions.push(`project-action ${cmd[1]} ${cmd[2]}`);
      return { value: { exitCode: 0, stdout: JSON.stringify({ message: ANSWER || REFUSAL }), stderr: '' } };
    }
    if (cmd[0] === 'set-field') {
      actions.push(`set-field ${cmd.slice(1).join(' ')}`);
      return { value: { exitCode: 0, stdout: JSON.stringify({ message: REFUSAL }), stderr: '' } };
    }
    if (cmd[0] === 'json' && (view as { state?: string }).state === 'error')
      return { value: { exitCode: 1, stdout: '', stderr: 'no reading' } };
    const out = cmd[0] === 'json' ? { ...(view as object), heldPrs: [HELD(queued)] } : detail();
    return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '' } };
  });
  o('fs.exists', () => ({ value: true }));
  o('session.usage', () => ({ value: { rateLimits: usageLimits } }));
  o('ui.open', (_: unknown, e: { id: string }) => {
    opened.push(e.id);
    return { value: { isPlaced: true } };
  });
  o('ui.close', (_: unknown, e: { id: string }) => {
    closed.push(e.id);
    return { value: undefined };
  });
  o('ui.toast', (_: unknown, e: { text: string }) => {
    toasts.push(e.text);
    return { value: undefined };
  });
  o('ui.invalidate', (_: unknown, e: unknown) => {
    invalidations.push(JSON.stringify(e));
    return { value: undefined };
  });
  o('ui.status', (_: unknown, e: { text?: string }) => {
    statuses.push(e.text);
    return { value: undefined };
  });
  o('prompt.fill', (_: unknown, e: { text: string }) => {
    filled.push(e.text);
    return { isFilled: true };
  });
  // the engine holds the callback and runs it when this answer comes: a shortened wait stands for CONFIRM_MS
  o('clock.after', async (_: unknown, e: { ms: number }) => {
    await new Promise((r) => setTimeout(r, Math.min(e.ms, 300)));
    return { value: undefined };
  });
  o('clock.every', () => ({ value: () => {} }));
  o('command.register', () => ({ value: { command: 'sf-dispatcher-sidebar' } }));
  o('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }));
}

// the sidebar's poll, run by its toggle: closing and opening the pane polls once
const repoll = async ($: any) => {
  await $.command.run({ command: 'sf-dispatcher-sidebar', args: '' });
  await $.command.run({ command: 'sf-dispatcher-sidebar', args: '' });
};

// The command's own poll is not awaited by the command: wait for it (and any run behind it) to end.
const settle = () => new Promise((r) => setTimeout(r, 150));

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
  expect((await ui.find({ type: 'Text', text: /Do the thing/ }))?.text).toBe('SF-0001  Do the thing');
  expect(await ui.find({ type: 'Text', text: /^review$/ })).toBeDefined();
  expect((await ui.find({ type: 'Markdown' }))?.props.text).toContain('Ship it.');
  await ui.press({ key: 'close' });
  expect(closed).toContain('task-view');
  await ui.unmount();
  await side.unmount();
});

for (const kind of ['task', 'project'])
  test(`the ${kind} overlay draws a dim line and an empty line under the title row`, async ($, on) => {
    const D = {
      ...DETAIL,
      kind,
      name: kind === 'project' ? 'Open' : DETAIL.name,
    };
    engine(on, () => D, []);
    await start($);
    const side = await $.ui.mount(SIDEBAR);
    await side.press({
      key: kind === 'project' ? 'project:OPEN' : 'task:SF-0001-x',
    });
    const ui = await $.ui.mount(OVERLAY);
    const line = await ui.find({ type: 'Text', text: /^─+$/ });
    expect(line).toBeDefined();
    expect(line.text.length).toBeLessThanOrEqual(OVERLAY.props.bodyColumns ?? 46);
    expect(line.props.dimColor).toBe(true);
    expect(await ui.find({ type: 'Text', text: /^ $/ })).toBeDefined();
    await ui.unmount();
    await side.unmount();
  });

test('Overview: the task bar, the percent-done bar and the agents line are gone', async ($, on) => {
  const counts = { total: 3, doing: 0, review: 1, blocked: 0, todo: 1, done: 1, cancelled: 4 };
  engine(on, () => DETAIL, [], [], { ...VIEW, counts });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /% done/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /^agents \d+\/\d+/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /█/ })).toBeUndefined();
  await side.unmount();
});

test('Overview: the stage counters stay', async ($, on) => {
  const counts = { total: 3, doing: 0, review: 1, blocked: 0, todo: 1, done: 1, cancelled: 4 };
  engine(on, () => DETAIL, [], [], { ...VIEW, counts });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /1 review · 1 todo/ })).toBeDefined();
  await side.unmount();
});

test('Overview: no grid of squares and no closed-projects action', async ($, on) => {
  engine(on, () => DETAIL, [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ key: 'grid:SF-0001-x' })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /■/ })).toBeUndefined();
  expect(await side.find({ key: 'closed' })).toBeUndefined();
  expect(await labels(side)).not.toContain('Show closed projects');
  await side.unmount();
});

test('the header row has no [ hide ] button', async ($, on) => {
  const opened: string[] = [];
  const closed: string[] = [];
  engine(on, () => DETAIL, opened, closed);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /running/ })).toBeDefined();
  expect(await side.find({ key: 'hide' })).toBeUndefined();
  expect(closed).toEqual([]);
  await side.unmount();
});

test('the overlay renders the task timeline, oldest first', async ($, on) => {
  const at = new Date(2026, 11, 5, 21, 0).getTime();
  const timeline = [
    { at, source: 'event', text: 'builder started (round 1)' },
    { at: at + 60000, source: 'log', text: 'dispatcher started builder' },
  ];
  engine(on, () => ({ ...DETAIL, timeline }), [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: 'Timeline (2)' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /builder started/ })).toBeUndefined();
  await ui.press({ key: 'timeline-toggle' });
  expect(await ui.find({ type: 'Text', text: /2026-12-05 21:00 builder started \(round 1\)/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /2026-12-05 21:01 dispatcher started builder/ })).toBeDefined();
  await ui.unmount();
  await side.unmount();
});

test('the overlay renders what a waiting task waits for', async ($, on) => {
  const waitsFor = ['dependencies not done: SF-0002', 'project SF is paused'];
  engine(on, () => ({ ...DETAIL, waitsFor }), [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: 'Waiting for' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: 'dependencies not done: SF-0002' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: 'project SF is paused' })).toBeDefined();
  await ui.unmount();
  await side.unmount();
});

test('the overlay renders the last review findings and the runs', async ($, on) => {
  const facts = {
    reason: '',
    detail: '',
    rounds: { rework: 1, ci: 0, conflict: 0 },
    retries: 0,
    tokens: 165,
    cost: 0.5,
    lastRun: '',
    review: {
      round: 2,
      verdict: 'changes_requested',
      findings: [{ severity: 'must-fix', where: 'src/b.ts:7', text: 'broken thing' }],
    },
    runs: [{ role: 'builder', round: 1, tokens: 150, cost: 0.5, secs: 12 }],
  };
  engine(on, () => ({ ...DETAIL, facts }), [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: /Last review \(round 2\) - changes_requested/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: 'must-fix src/b.ts:7: broken thing' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /^builder +r1 +150 +\$0\.50 +12s$/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /^role +round +tokens +cost +time$/ })).toBeDefined();
  await ui.unmount();
  await side.unmount();
});

test('the overlay shows a header chip, labelled facts, a problem line and hides routine timeline records until show all', async ($, on) => {
  const facts = {
    reason: '',
    detail: '',
    rounds: { rework: 0, ci: 0, conflict: 0 },
    retries: 0,
    tokens: 7700,
    cost: 0.46,
    lastRun: '',
    chip: 'review · awaiting review',
    problem:
      'Review failed: the reviewer could not record its verdict; latest review failed (round 1 approved earlier)',
  };
  const at = new Date(2026, 11, 5, 21, 0).getTime();
  const timeline = [
    { at, source: 'event', text: 'status doing -> review' },
    { at: at + 1000, source: 'event', text: 'git rev-parse failed after 0 s', minor: true },
  ];
  engine(on, () => ({ ...DETAIL, facts, timeline, name: 'T00011-x' }), [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: /^review · awaiting review$/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /^Branch +task\/SF-0001-x$/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /^Cost +\$0\.46 · 7\.7k tokens$/ })).toBeDefined();
  expect(
    await ui.find({ type: 'Text', text: /^Review failed: .*latest review failed \(round 1 approved earlier\)$/ }),
  ).toBeDefined();
  expect(await ui.find({ type: 'Text', text: 'Timeline (1)' })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /status doing -> review/ })).toBeUndefined();
  await ui.press({ key: 'timeline-toggle' });
  expect(await ui.find({ type: 'Text', text: /status doing -> review/ })).toBeDefined();
  expect(await ui.find({ type: 'Text', text: /rev-parse failed/ })).toBeUndefined();
  await ui.press({ key: 'timeline-all' });
  expect(await ui.find({ type: 'Text', text: /rev-parse failed/ })).toBeDefined();
  await ui.press({ key: 'timeline-toggle' });
  expect(await ui.find({ type: 'Text', text: /status doing -> review/ })).toBeUndefined();
  await ui.unmount();
  await side.unmount();
});

test('the overlay shows no problem line for a task without a problem', async ($, on) => {
  const facts = {
    reason: '',
    detail: '',
    rounds: { rework: 0, ci: 0, conflict: 0 },
    retries: 0,
    tokens: 0,
    cost: null,
    lastRun: '',
    problem: '',
  };
  engine(on, () => ({ ...DETAIL, facts }), [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: /Review failed|Blocked:/ })).toBeUndefined();
  expect(await ui.find({ type: 'Text', text: /^PR +#1$/ })).toBeUndefined();
  await ui.unmount();
  await side.unmount();
});

test('the overlay tolerates facts without review or runs', async ($, on) => {
  const facts = {
    reason: '',
    detail: '',
    rounds: { rework: 0, ci: 0, conflict: 0 },
    retries: 0,
    tokens: 0,
    cost: null,
    lastRun: '',
  };
  engine(on, () => ({ ...DETAIL, facts }), [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await ui.find({ type: 'Text', text: /rework 0 · CI 0 · conflicts 0/ })).toBeDefined();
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

test('sf-dispatcher-sidebar closes the open sidebar and opens it again', async ($, on) => {
  const opened: string[] = [];
  const closed: string[] = [];
  engine(on, () => DETAIL, opened, closed);
  await start($);
  expect(opened.filter((id) => id === 'dispatcher-status')).toHaveLength(1);
  await $.command.run({ command: 'sf-dispatcher-sidebar', args: '' });
  expect(closed).toContain('dispatcher-status');
  await $.command.run({ command: 'sf-dispatcher-sidebar', args: '' });
  expect(opened.filter((id) => id === 'dispatcher-status')).toHaveLength(2);
});

test('sf-dispatcher-reset returns the sidebar to the Overview tab', async ($, on) => {
  engine(on, () => DETAIL, []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:metrics' });
  expect(await side.find({ key: 'tab:overview' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^Projects ─+ \d+$/ })).toBeUndefined();
  await $.command.run({ command: 'sf-dispatcher-reset', args: '' });
  expect(await side.find({ type: 'Text', text: /^Projects ─+ \d+$/ })).toBeDefined();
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
  await repoll($);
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
    { kind: 'seven_day', percentUsed: 80, resetsAt: at(24 * H + 30_000) },
  ];
  usageLimits = limits;
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(statuses[statuses.length - 1]).toContain('↻4h52m');
  expect(statuses[statuses.length - 1]).toContain('↻1d0h');
  await side.unmount();
});

test('plan usage is the status line: both windows, a hold marker, cleared with no reading; not in the sidebar', async ($, on) => {
  const H = 3600_000;
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const limits = [
    { kind: 'five_hour', percentUsed: 62, resetsAt: at(80 * 60_000 + 30_000) },
    { kind: 'seven_day', percentUsed: 80, resetsAt: at(72 * H + 30_000) },
  ];
  engine(on, () => DETAIL, [], [], { ...VIEW, usageHold: '14:05 UTC' });
  usageLimits = limits;
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const last = statuses[statuses.length - 1];
  expect(last).toContain('5h ███░░ 62% ↻1h20m');
  expect(last).toContain('7d ████░ 80% ↻3d0h');
  expect(last).toContain('⏸ usage hold until 14:05 UTC');
  expect(await side.find({ type: 'Text', text: /↻1h20m/ })).toBeUndefined();
  await side.unmount();
});

test('the status line is cleared with no factory reading and carries no hold marker without a hold', async ($, on) => {
  engine(on, () => DETAIL, [], [], { ...VIEW, state: 'error' });
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(statuses.length).toBeGreaterThan(0);
  expect(statuses[statuses.length - 1]).toBeUndefined();
  await side.unmount();
});

test('the status line leads with the task bar, done/total, and agents, then usage', async ($, on) => {
  engine(on, () => DETAIL, [], [], { ...VIEW, maxAgents: '3' });
  usageLimits = [{ kind: 'five_hour', percentUsed: 62, resetsAt: '' }];
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const last = statuses[statuses.length - 1] ?? '';
  expect(last).toMatch(/^\S+ 0\/1 · agents 0\/3 │ /);
  expect(last).not.toMatch(/working|review|need you/);
  expect(last).toContain('5h');
  await side.unmount();
});

const BOX = (memUsedMb: number, load: number) => ({ memUsedMb, memTotalMb: 2970, load, cpus: 3, minFreeMb: 256 });
async function boxStatus(
  $: Parameters<Parameters<typeof test>[1]>[0],
  on: Parameters<typeof engine>[0],
  box: ReturnType<typeof BOX> | null,
) {
  engine(on, () => DETAIL, [], [], { ...VIEW, box });
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const last = statuses[statuses.length - 1] ?? '';
  await side.unmount();
  return last;
}

test('the status line leaves memory and CPU out while they are healthy', async ($, on) => {
  const last = await boxStatus($, on, BOX(820, 1.2));
  expect(last).not.toContain('mem');
  expect(last).not.toContain('cpu');
  expect(last).not.toContain('\u001b');
});

test('the status line stays plain text, with the figures, when memory is low or CPU is over', async ($, on) => {
  const last = await boxStatus($, on, BOX(2800, 4)); // 170 MB free < 256
  expect(last).toContain('mem 2.7/2.9 GB');
  expect(last).toContain('cpu 4/3');
  expect(last).not.toContain('\u001b');
});

test('an unreadable box shows ? for each gauge in the status line', async ($, on) => {
  const last = await boxStatus($, on, null);
  expect(last).toContain('mem ? · cpu ? · disk ?');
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

const labels = async (ui: any) => (await ui.findAll({ type: 'Button' })).map((b: any) => b.props.label);

test('a running dispatcher shows Pause and Stop, no Start, and no hotkeys', async ($, on) => {
  engine(on, () => DETAIL, []);
  VIEW.running = true;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const l = await labels(side);
  expect(l).toContain('Pause');
  expect(l).toContain('Stop');
  expect(l).not.toContain('Start');
  for (const b of await side.findAll({ type: 'Button' })) expect(b.props.hotkey).toBeUndefined();
  await side.unmount();
});

test('a stopped dispatcher shows only Start', async ($, on) => {
  engine(on, () => DETAIL, []);
  VIEW.running = false;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const l = await labels(side);
  expect(l).toContain('Start');
  expect(l).not.toContain('Pause');
  expect(l).not.toContain('Stop');
  await side.unmount();
  VIEW.running = true;
});

test('the first click on Stop asks to confirm and does not stop; the second stops', async ($, on) => {
  engine(on, () => DETAIL, []);
  actions.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'stop' });
  expect(actions).toEqual([]);
  expect(await labels(side)).toContain('Confirm stop');
  await side.press({ key: 'stop' });
  expect(actions).toEqual(['stop']);
  await side.unmount();
});

test('Overview: the projects table sits below the stage counters and omits closed projects', async ($, on) => {
  engine(on, () => DETAIL, []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /^Projects ─+ \d+$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /OLD/ })).toBeUndefined();
  await side.unmount();
});

const EST = (over: Record<string, unknown> = {}) => ({
  noData: false,
  timeSeconds: { optimistic: 5400, pessimistic: 10800 },
  usd: { optimistic: 3, pessimistic: 8.4 },
  stoppedByBudget: false,
  needsPeople: false,
  waits: 0,
  ...over,
});
const withEstimate = (estimate: unknown, status = 'active') => {
  const [open, old] = VIEW.projects as Record<string, unknown>[];
  return { ...VIEW, projects: [{ ...open, status, estimate }, old] };
};

const ALL = (over: Record<string, unknown> = {}) => ({ all: EST(over), projects: {} });
const overviewCase = (title: string, view: Record<string, unknown>, re: RegExp | null, cols = 46, gone?: RegExp) =>
  test(`Overview estimate: ${title}`, async ($, on) => {
    engine(on, () => DETAIL, [], [], { ...VIEW, ...view });
    await start($);
    const side = await $.ui.mount({ ...SIDEBAR, props: { ...SIDEBAR.props, bodyColumns: cols } });
    if (re) expect(await side.find({ type: 'Text', text: re })).toBeDefined();
    if (gone) expect(await side.find({ type: 'Text', text: gone })).toBeUndefined();
    await side.unmount();
  });
const PEND = { total: 3, doing: 0, review: 1, blocked: 0, todo: 1, done: 1, cancelled: 0 };
overviewCase(
  'shows a time and cost range next to the counter',
  { counts: PEND, estimate: ALL() },
  /1 review · 1 todo · 1\.5–3h \$3–8/,
);
overviewCase(
  'says no data yet below 3 finished tasks',
  { counts: PEND, estimate: ALL({ noData: true, timeSeconds: null, usd: null }) },
  /no data yet/,
  46,
  /\$3/,
);
overviewCase(
  'marks waits on people and budget stops',
  { counts: PEND, estimate: ALL({ waits: 2, stoppedByBudget: true }) },
  /\$3–8! · 2 waits/,
);
overviewCase(
  'is absent with no pending tasks',
  { counts: { ...PEND, review: 0, todo: 0 }, estimate: ALL() },
  null,
  46,
  /1\.5|no data/,
);
overviewCase(
  'goes on its own line in a narrow pane',
  { counts: PEND, estimate: ALL({ waits: 2, stoppedByBudget: true }) },
  /^1\.5–3h \$3–8! · 2 waits$/,
  30,
);

overviewCase(
  'shows the open idea count after the counters',
  { counts: PEND, ideas: { open: 2, parked: 1 } },
  /1 review · 1 todo · 2 ideas/,
);
overviewCase(
  'shows nothing for ideas when none are open',
  { counts: PEND, ideas: { open: 0, parked: 3 } },
  /1 review · 1 todo/,
  46,
  /idea/,
);
overviewCase('cuts the counters on a narrow pane', { counts: PEND, ideas: { open: 12, parked: 0 } }, /^1 review/, 14);

test('Overview table: an active project shows its time and cost range', async ($, on) => {
  engine(on, () => DETAIL, [], [], withEstimate(EST()));
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /OPEN.*1\.5–3h \$3–8/ })).toBeDefined();
  await side.unmount();
});

const estimateCase = (title: string, est: unknown, re: RegExp, gone?: RegExp) =>
  test(`Overview table: ${title}`, async ($, on) => {
    engine(on, () => DETAIL, [], [], withEstimate(est));
    await start($);
    const side = await $.ui.mount(SIDEBAR);
    expect(await side.find({ type: 'Text', text: re })).toBeDefined();
    if (gone) expect(await side.find({ type: 'Text', text: gone })).toBeUndefined();
    await side.unmount();
  });
estimateCase(
  'below 3 finished tasks it says no data yet',
  EST({ noData: true, timeSeconds: null, usd: null }),
  /OPEN.*no data yet/,
  /\$/,
);
estimateCase(
  'a project waiting shows waiting, not a guess',
  EST({ needsPeople: true, waits: 1 }),
  /OPEN.*waiting/,
  /1\.5/,
);
estimateCase('a project over budget is marked', EST({ stoppedByBudget: true }), /OPEN.*\$3–8!/);

test('Overview table: paused and done projects show no estimate', async ($, on) => {
  engine(on, () => DETAIL, [], [], withEstimate(EST(), 'paused'));
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /OPEN/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /1\.5h|\$3/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /OLD/ })).toBeUndefined();
  await side.unmount();
});

test('Overview table: on a narrow pane the estimate is dropped and rows keep one width', async ($, on) => {
  engine(on, () => DETAIL, [], [], withEstimate(EST()));
  await start($);
  const side = await $.ui.mount({ ...SIDEBAR, props: { ...SIDEBAR.props, bodyColumns: 30 } });
  expect(await side.find({ type: 'Text', text: /1\.5h|\$3/ })).toBeUndefined();
  const rows = (await side.findAll({ type: 'Text', text: /OPEN|ID +│/ })).map(
    (t: any) => String(t.props.text ?? t.text ?? '').length,
  );
  for (const n of rows) expect(n).toBeLessThanOrEqual(30);
  await side.unmount();
});

test('the project overlay shows the buttons of its status; one click confirms, two run, a refusal shows', async ($, on) => {
  const PROJECT = { ...DETAIL, kind: 'project', name: 'Open', projectActions: ['pause', 'close'] };
  engine(on, () => PROJECT, []);
  actions.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'project:OPEN' });
  const ui = await $.ui.mount({ ...OVERLAY, props: { ...OVERLAY.props, title: 'Open' } });
  expect(await labels(ui)).toEqual(expect.arrayContaining(['Pause', 'Close']));
  expect(await labels(ui)).not.toContain('Approve');
  await ui.press({ key: 'project-pause' });
  expect(actions).toEqual([]);
  expect(await labels(ui)).toContain('Pause? Click to confirm');
  await ui.press({ key: 'project-pause' });
  expect(actions).toEqual(['project-action pause Open']);
  expect(await ui.find({ type: 'Text', text: /live agent/ })).toBeDefined();
  await ui.unmount();
  await side.unmount();
});

test('held PRs: listed with CI, verdict and why; MERGE confirms before acting; queued is shown', async ($, on) => {
  engine(on, () => DETAIL, []);
  actions.length = 0;
  refuseMerge = false;
  queued = false;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /CI success · approved · protected path/ })).toBeDefined();
  await side.press({ key: 'held-open:SF-0001-x' });
  await side.press({ key: 'merge:SF-0001-x' });
  expect(actions).not.toContain('merge SF-0001-x');
  await side.press({ key: 'merge-confirm:SF-0001-x' });
  expect(actions).toContain('merge SF-0001-x');
  expect(await side.find({ type: 'Text', text: /merge queued/ })).toBeDefined();
  expect(await side.find({ key: 'merge:SF-0001-x' })).toBeUndefined();
  await side.unmount();
});

test('held PRs: a refusal is shown and MERGE stays', async ($, on) => {
  engine(on, () => DETAIL, []);
  actions.length = 0;
  refuseMerge = true;
  queued = false;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'merge:SF-0001-x' });
  await side.press({ key: 'merge-confirm:SF-0001-x' });
  expect(await side.find({ type: 'Text', text: /CI is failing/ })).toBeDefined();
  expect(await side.find({ key: 'merge:SF-0001-x' })).toBeDefined();
  refuseMerge = false;
  await side.unmount();
});

test('toasts: a new blocked task, finished review and human task each show one toast; a repeat does not', async ($, on) => {
  toasts.length = 0;
  eventsText = '';
  const opened: string[] = [];
  engine(on, () => DETAIL, opened);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  // the command starts a poll without waiting for it
  const poll = async () => {
    await repoll($);
    await new Promise((r) => setTimeout(r, 150));
  };
  await poll(); // the first read only records what exists
  expect(toasts).toEqual([]);
  const t0 = Date.now() - 1000;
  eventsText = [
    { t: t0, type: 'status', to: 'blocked', task: 'SF-0002-b' },
    { t: t0 + 1, type: 'reviewer_finished', task: 'SF-0001-x' },
  ]
    .map((e) => JSON.stringify(e))
    .join('\n');
  await poll();
  expect(toasts.sort()).toEqual(['SF-0002-b is blocked', 'review finished: SF-0001-x']);
  await poll(); // the same events again: nothing new
  expect(toasts).toHaveLength(2);
  const human = {
    name: 'SF-0003-h',
    project: 'SF',
    status: 'todo',
    stage: 'you',
    assignee: 'human',
    info: '',
    stats: '',
  };
  (VIEW.rows as unknown[]).push(human);
  await poll();
  expect(toasts).toHaveLength(3);
  expect(toasts[2]).toBe('SF-0003-h needs you');
  await poll();
  expect(toasts).toHaveLength(3);
  (VIEW.rows as unknown[]).pop();
  await side.press({ key: 'alert:SF-0002-b' });
  expect(opened).toContain('task-view');
  await side.unmount();
});

test('alerts: a re-reviewed task shows one entry with the latest verdict and an age; Clear empties the list', async ($, on) => {
  toasts.length = 0;
  const rowsBefore = [...(VIEW.rows as unknown[])];
  (VIEW.rows as { verdict?: string }[])[0]!.verdict = 'failed';
  eventsText = '';
  engine(on, () => DETAIL, []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const poll = async () => {
    await repoll($);
    await new Promise((r) => setTimeout(r, 150));
  };
  await poll();
  const now = Date.now();
  const ev = (t: number) => JSON.stringify({ t, type: 'reviewer_finished', task: 'SF-0001-x' });
  eventsText = [ev(now - 120000), ev(now - 60000), ev(now - 1000)].join('\n');
  await poll();
  const found = (await side.findAll({ type: 'Button' })).filter((b) => String(b.props.key ?? '').startsWith('alert:'));
  expect(found).toHaveLength(1);
  expect(await labels(side)).toContain('✗ SF-0001 review failed · 1s');
  expect(toasts.filter((t) => t.startsWith('review finished'))).toHaveLength(3);
  await side.press({ key: 'alerts-clear' });
  expect((await labels(side)).some((l) => l.includes('failed'))).toBe(false);
  await side.unmount();
  VIEW.rows = rowsBefore as never;
});

test('sections: Needs you and Alerts each appear only with rows; an approval is no alert', async ($, on) => {
  const rowsBefore = [...(VIEW.rows as unknown[])];
  (VIEW.rows as { verdict?: string }[])[0]!.verdict = 'approved';
  eventsText = '';
  engine(on, () => DETAIL, [], [], { ...VIEW, attention: [], attentionItems: [] });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const poll = async () => {
    await repoll($);
    await new Promise((r) => setTimeout(r, 150));
  };
  await poll();
  const now = Date.now();
  // neither: no header, no Clear
  expect(await side.find({ type: 'Text', text: /^Needs you/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /^Alerts/ })).toBeUndefined();
  expect(await side.find({ key: 'alerts-clear' })).toBeUndefined();
  // an approval is not an alert
  eventsText = JSON.stringify({ t: now - 1000, type: 'reviewer_finished', task: 'SF-0001-x' });
  await poll();
  expect(await side.find({ type: 'Text', text: /^Alerts/ })).toBeUndefined();
  // a blocked task is
  eventsText += '\n' + JSON.stringify({ t: now - 500, type: 'status', to: 'blocked', task: 'SF-0002-b' });
  await poll();
  expect(await side.find({ type: 'Text', text: /^Alerts ─+ 1$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^Needs you/ })).toBeUndefined();
  await side.press({ key: 'alerts-clear' });
  expect(await side.find({ type: 'Text', text: /^Alerts/ })).toBeUndefined();
  await side.unmount();
  VIEW.rows = rowsBefore as never;
});

test('the cost section shows dollars per project, recent days and a bar against max_usd, warning near the limit', async ($, on) => {
  const proj = (id: string, usd: number, maxUsd: number | null) => ({
    ...(VIEW.projects as any[])[0],
    id,
    name: id,
    cost: {
      usd,
      maxUsd,
      share: maxUsd == null ? null : usd / maxUsd,
      perDay: [
        { day: '2026-12-04', usd: usd / 2 },
        { day: '2026-12-05', usd: usd / 2 },
      ],
    },
  });
  const view = { ...VIEW, projects: [proj('CALM', 2, 10), proj('HOT', 9, 10)] };
  engine(on, () => DETAIL, [], [], view);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:metrics' });
  expect(await side.find({ type: 'Text', text: /^Cost ─+ \d+$/ })).toBeDefined();
  const calm = await side.find({ type: 'Text', text: /^CALM +\$/ });
  expect(calm?.text).toContain('$2.00');
  expect(calm?.text).toContain('20% of $10');
  expect(calm?.text).not.toContain('⚠');
  const hot = await side.find({ type: 'Text', text: /^HOT +\$/ });
  expect(hot?.text).toContain('90% of $10');
  expect(hot?.text).toContain('⚠');
  expect(await side.find({ type: 'Text', text: /12-04 \$5\.50 · 12-05 \$5\.50/ })).toBeDefined();
  await side.unmount();
});

const WEEK = (week: string, done: number, merged: number, usd: number, rate: number) => ({
  week,
  done,
  merged,
  usd,
  firstPass: 0,
  firstPassRate: rate,
});

test('looking back with 3+ weeks shows week rows and shared-scale cost bars; $0 projects are left out', async ($, on) => {
  const weekly = {
    weeks: [WEEK('2026-11-16', 1, 1, 1, 1), WEEK('2026-11-23', 0, 0, 0, 0), WEEK('2026-11-30', 4, 3, 12.5, 0.75)],
    costPerProject: [
      { project: 'BIG', usd: [0, 0, 8] },
      { project: 'SML', usd: [1, 0, 0] },
      { project: 'ZERO', usd: [0, 0, 0] },
    ],
    days: [],
    costPerProjectDay: [],
  };
  engine(on, () => DETAIL, [], [], { ...VIEW, weekly });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:metrics' });
  expect(await side.find({ type: 'Text', text: /^Looking back ─+ \d+$/ })).toBeDefined();
  const w = await side.find({ type: 'Text', text: /^Week of 11-30 4 done/ });
  expect(w?.text).toBe('Week of 11-30 4 done · 3 merged · $12.50');
  expect(String(w?.text).length).toBeLessThanOrEqual(46);
  expect(await side.find({ type: 'Text', text: /^ {2}first-pass 75%$/ })).toBeDefined();
  expect((await side.find({ type: 'Text', text: /^BIG +\$8\.00 ▁▁█$/ }))?.text).toBeDefined();
  // shared maximum: SML's $1 is 1/8 of BIG's, not a full bar
  expect((await side.find({ type: 'Text', text: /^SML +\$1\.00 ▂▁▁$/ }))?.text).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^ZERO/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /dollars per week/ })).toBeDefined();
  await side.unmount();
});

test('looking back with fewer than 3 weeks shows one row per day', async ($, on) => {
  const weekly = {
    weeks: [WEEK('2026-11-30', 4, 3, 12.5, 0.75)],
    costPerProject: [{ project: 'SBUX', usd: [12.5] }],
    days: [
      { day: '2026-12-01', done: 1, usd: 2.5 },
      { day: '2026-12-02', done: 3, usd: 10 },
    ],
    costPerProjectDay: [{ project: 'SBUX', usd: [2.5, 10] }],
  };
  engine(on, () => DETAIL, [], [], { ...VIEW, weekly });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:metrics' });
  expect(await side.find({ type: 'Text', text: /^12-02 3 done · \$10\.00$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^Week of/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /^SBUX +\$12\.50 ▂█$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /dollars per day/ })).toBeDefined();
  await side.unmount();
});

const ITEMS = [
  {
    text: 'SF-0001-x approved, held for you: merge it by hand',
    action: 'merge',
    kind: 'task',
    target: 'SF-0001-x',
    pr: '',
    id: 'SF-0001',
    prNumber: '',
    title: 'approved, held for you: merge it by hand',
  },
  {
    text: 'SF-0002-y: review failed, read its ## Review and Log',
    action: 'review',
    kind: 'task',
    target: 'SF-0002-y',
    pr: '',
    id: 'SF-0002',
    prNumber: '',
    title: 'review failed, read its ## Review and Log',
  },
  {
    text: 'Open complete: close it with /sf:project:done OPEN',
    action: 'close',
    kind: 'project',
    target: 'OPEN',
    pr: '',
    id: 'OPEN',
    prNumber: '',
    title: 'complete: close it with /sf:project:done OPEN',
  },
  {
    text: 'SF-0003-z approved, held for you: merge it by hand',
    action: 'merge',
    kind: 'task',
    target: 'SF-0003-z',
    pr: '',
    id: 'SF-0003',
    prNumber: '',
    title: 'approved, held for you: merge it by hand',
  },
];

test('attention: one flat list, entry click opens the task, badge counts folded and unfolded', async ($, on) => {
  const opened: string[] = [];
  const v = { ...VIEW, attention: ITEMS.map((i) => i.text), attentionItems: ITEMS };
  engine(on, () => DETAIL, opened, [], v);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  // folded: the first three entries; the badge still counts all four
  expect(await side.find({ type: 'Text', text: /^Needs you ─+ 4$/ })).toBeDefined();
  expect(await labels(side)).toContain('+1 more');
  expect(await labels(side)).not.toContain('show less');
  for (const b of await side.findAll({ type: 'Button' })) expect(b.props.hotkey).toBeUndefined();
  await side.press({ key: 'attention' });
  expect(await labels(side)).toContain('show less');
  expect(await side.find({ type: 'Text', text: /^Needs you ─+ 4$/ })).toBeDefined();
  await side.press({ key: 'attn:task:SF-0003-z:SF-0003-z approved, held for you: merge it by hand' });
  expect(opened).toContain('task-view');
  await side.unmount();
});

test('the project overlay has a button per priority and merge value, marks the current, confirms, shows a refusal', async ($, on) => {
  const PROJECT = { ...DETAIL, kind: 'project', name: 'Open', frontmatter: { priority: 'medium', merge: 'auto' } };
  engine(on, () => PROJECT, []);
  actions.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'project:OPEN' });
  const ui = await $.ui.mount({ ...OVERLAY, props: { ...OVERLAY.props, title: 'Open' } });
  expect(await labels(ui)).toEqual(expect.arrayContaining(['low', '[medium]', 'high', 'critical', '[auto]', 'manual']));
  await ui.press({ key: 'field-priority:high' });
  expect(actions).toEqual([]);
  expect(await labels(ui)).toContain('Set priority to high? Click to confirm');
  await ui.press({ key: 'field-priority:high' });
  expect(actions).toEqual(['set-field project Open priority high']);
  expect(await ui.find({ type: 'Text', text: /live agent/ })).toBeDefined();
  await ui.unmount();
  await side.unmount();
});

test('the task overlay has merge buttons only, confirmed before acting', async ($, on) => {
  engine(on, () => ({ ...DETAIL, frontmatter: { ...DETAIL.frontmatter, merge: 'manual' } }), [], []);
  actions.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  expect(await labels(ui)).toEqual(expect.arrayContaining(['auto', '[manual]']));
  expect(await labels(ui)).not.toContain('critical');
  await ui.press({ key: 'field-merge:auto' });
  expect(actions).toEqual([]);
  await ui.press({ key: 'field-merge:auto' });
  expect(actions).toEqual(['set-field task SF-0001-x merge auto']);
  await ui.unmount();
  await side.unmount();
});

test('tabs: Overview is first, one tab shows only its sections, the count stays on the Overview label, the selection survives a poll', async ($, on) => {
  const v = { ...VIEW, attention: ['a', 'b', 'c'], attentionItems: [] };
  engine(on, () => DETAIL, [], [], v);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await labels(side)).toContain('Overview (3)');
  expect(await labels(side)).toContain('Projects');
  expect(await labels(side)).toContain('Metrics');
  expect(await side.find({ type: 'Text', text: /^Projects ─+ \d+$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^Cost ─+ \d+$/ })).toBeUndefined();
  await side.press({ key: 'tab:projects' });
  expect(await side.find({ key: 'pick:OPEN' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^Needs you ─+ \d+$/ })).toBeUndefined();
  expect(await labels(side)).toContain('Overview (3)');
  await side.press({ key: 'tab:metrics' });
  expect(await side.find({ key: 'pick:OPEN' })).toBeUndefined();
  expect(await labels(side)).toContain('Overview (3)');
  await side.press({ key: 'tab:overview' });
  expect(await side.find({ type: 'Text', text: /^Needs you ─+ \d+$/ })).toBeDefined();
  await side.unmount();
});

test('section header keeps the count at every supported width', () => {
  for (const cols of [24, 30, 60]) {
    for (const [title, count] of [
      ['Needs you', 12],
      ['Held PRs', 3],
      ['Looking back', 4],
      ['Log', undefined],
    ] as const) {
      const p = sectionParts(cols, title, count);
      const width = p.title.length + 1 + p.line.length + (p.count ? 1 + p.count.length : 0);
      expect(width).toBeLessThanOrEqual(cols);
      expect(p.count).toBe(count === undefined ? '' : String(count));
      expect(p.line.length).toBeGreaterThan(0);
    }
  }
});

test('Needs you: one flat list ordered by action, no Next block, no group labels, header counts all', async ($, on) => {
  const item = (action: string, target: string, text: string) => ({
    text,
    action,
    kind: 'task',
    target,
    pr: '',
    id: target.slice(0, 7),
    prNumber: '',
    title: text,
  });
  const items = [
    item('unblock', 'SF-0009-b', 'SF-0009-b blocked (CI): x'),
    item('do', 'SF-0005-d', 'SF-0005-d do'),
    item('merge', 'SF-0003-z', 'SF-0003-z held'),
    item('review', 'SF-0004-r', 'SF-0004-r review'),
  ];
  engine(on, () => DETAIL, [], [], { ...VIEW, attention: items.map((i) => i.text), attentionItems: items });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: /^Needs you ─+ 4$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^Next/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /^(merge|review|do|unblock) \(\d+\)$/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /SF-0003-z held/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /SF-0004-r review/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /SF-0005-d do/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /SF-0009-b blocked/ })).toBeUndefined(); // 4th: behind "+1 more"
  expect(await side.find({ type: 'Button', text: /\+1 more/ })).toBeDefined();
  await side.unmount();
});

test('Needs you: with nothing needing the person it says so', async ($, on) => {
  engine(on, () => DETAIL, [], [], { ...VIEW, attention: [], attentionItems: [] });
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  expect(await side.find({ type: 'Text', text: 'Nothing needs you' })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /^Needs you/ })).toBeUndefined();
  await side.unmount();
});

const SL_VIEW = {
  counts: { total: 10, doing: 2, review: 1, blocked: 1, todo: 3, done: 3, cancelled: 0 },
  agents: { total: 2, builders: 2, reviewers: 0, scouts: 0, resolvers: 0, planners: 0 },
  maxAgents: '3',
  attention: ['a', 'b'],
  limits: [{ kind: 'five_hour', percentUsed: 62, resetsAt: '' }],
  usageHold: '',
  box: { memUsedMb: 800, memTotalMb: 2900, load: 1.2, cpus: 3, minFreeMb: 256 },
} as never;

test('status line: the bar has one symbol per stage and marks blocked', () => {
  const bar = taskBar({ done: 3, review: 1, doing: 2, blocked: 1, todo: 3 }, 20);
  expect(bar).toHaveLength(20);
  for (const s of ['█', '▓', '▒', '░', '✗']) expect(bar).toContain(s);
});

const ALERT_VIEW = {
  ...(SL_VIEW as object),
  box: { memUsedMb: 2700, memTotalMb: 2900, load: 4, cpus: 3, minFreeMb: 256, diskFreeMb: 19 * 1024 },
} as never;

test('status line: bar, done/total, agents, usage, then memory/CPU, in that order', () => {
  const t = statusLine(ALERT_VIEW, 0);
  const at = ['3/10', 'agents 2/3', '5h', 'mem 2.6/2.8 GB', 'cpu 4/3', 'disk 19G'].map((s) => t.indexOf(s));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
  expect(t.indexOf('█')).toBeLessThan(at[0]);
  expect(t).not.toMatch(/\u001b/);
  expect(t).not.toMatch(/working|review|need you/);
});

test('status line: no tasks leaves no bar and keeps the rest', () => {
  const t = statusLine(
    {
      ...(SL_VIEW as object),
      counts: { total: 0, doing: 0, review: 0, blocked: 0, todo: 0, done: 0, cancelled: 0 },
    } as never,
    0,
  );
  expect(t).toMatch(/^0\/0 · agents 2\/3/);
  expect(t.split(' · ')[0]).not.toMatch(/[█▓▒░✗]/);
  expect(t).not.toContain('cpu');
});

test('status line: a narrow width drops the bar, then 5h, then the alert gauges', () => {
  const v = slv({
    ...(ALERT_VIEW as object),
    limits: [
      { kind: 'five_hour', percentUsed: 62, resetsAt: '' },
      { kind: 'seven_day', percentUsed: 81, resetsAt: '' },
    ],
  });
  const len = (t: string) => Array.from(t).length;
  const full = statusLine(v, 0);
  expect(full).toContain('7d');
  expect(full.split(' · ')[0].match(/[█▓▒░✗]/g)?.length).toBe(20);
  // bar 5 cells: everything else stays
  const short = statusLine(v, 0, len(full) - 1);
  expect(short.split(' · ')[0].match(/[█▓▒░✗]/g)?.length).toBe(5);
  for (const k of ['5h', '7d', 'mem', 'cpu 4/3', 'disk 19G']) expect(short).toContain(k);
  // bar gone, the rest stays
  const noBar = statusLine(v, 0, len(short) - 1);
  expect(noBar.split(' · ')[0]).not.toMatch(/[█▓▒░✗]/);
  for (const k of ['5h', '7d', 'mem', 'cpu 4/3', 'disk 19G']) expect(noBar).toContain(k);
  // 5h gone, gauges stay
  const no5h = statusLine(v, 0, len(noBar) - 1);
  expect(no5h).not.toContain('5h');
  for (const k of ['7d', 'mem', 'cpu 4/3', 'disk 19G']) expect(no5h).toContain(k);
  // gauges gone
  const bare = statusLine(v, 0, len(no5h) - 1);
  expect(bare).toBe('3/10 · agents 2/3 │ ◆ 1 blocked');
  // narrower than the never-dropped parts: printed in full anyway
  expect(statusLine(v, 0, 3)).toBe(bare);
});

test('status line: narrow with no alerts drops the bar then 5h; the hold marker, attention and state stay', () => {
  const v = slv({
    usageHold: '14:05 UTC',
    paused: true,
    running: true,
    heldPrs: [held(false)],
    box: { memUsedMb: 800, memTotalMb: 2900, load: 1.2, cpus: 3, minFreeMb: 256, diskFreeMb: 90000 },
  });
  const full = statusLine(v, 0);
  expect(full).not.toMatch(/mem|cpu|disk/);
  const short = statusLine(v, 0, Array.from(full).length - 1);
  expect(short.split(' · ')[0].match(/[█▓▒░✗]/g)?.length).toBe(5);
  const noBar = statusLine(v, 0, Array.from(short).length - 1);
  expect(noBar.split(' · ')[0]).not.toMatch(/[█▓▒░✗]/);
  expect(noBar).toContain('5h');
  const no5h = statusLine(v, 0, Array.from(noBar).length - 1);
  expect(no5h).not.toContain('5h');
  expect(no5h).toContain('⏸ usage hold until 14:05 UTC');
  const t = statusLine(v, 0, 1);
  expect(t).toBe('3/10 · agents 2/3 │ ◆ 1 blocked · 1 to merge · ⏸ paused │ ⏸ usage hold until 14:05 UTC');
});

test('status line: width counts characters, so ◆ is one', () => {
  const v = slv({
    heldPrs: [],
    box: { memUsedMb: 800, memTotalMb: 2900, load: 1, cpus: 3, minFreeMb: 256, diskFreeMb: 90000 },
  });
  const bare = '3/10 · agents 2/3 │ ◆ 1 blocked';
  expect(bare.length).toBe(Array.from(bare).length); // ◆ is a single UTF-16 unit; a byte count would differ
  expect(statusLine(v, 0, Array.from(bare).length + 100)).toContain('5h');
  const t = statusLine(v, 0, Array.from(bare).length + Array.from(' │ 5h ███░░ 62%').length);
  expect(t).toBe('3/10 · agents 2/3 │ ◆ 1 blocked │ 5h ███░░ 62%');
});

test('status line: the usage hold marker still shows', () => {
  expect(statusLine({ ...(SL_VIEW as object), usageHold: '14:05 UTC' } as never, 0)).toContain(
    '⏸ usage hold until 14:05 UTC',
  );
});

const slv = (over: Record<string, unknown>) => ({ ...(SL_VIEW as object), ...over }) as never;
const held = (queued: boolean) => ({ task: 'T1', queued });
const doItem = { action: 'do', text: 'x' };

test('status line: no attention segment and no state when everything is 0 or healthy', () => {
  const t = statusLine(
    slv({
      counts: { total: 4, doing: 1, review: 0, blocked: 0, todo: 2, done: 1, cancelled: 0 },
      running: true,
      paused: false,
      heldPrs: [held(true)],
      attentionItems: [{ action: 'unblock', text: 'y' }],
    }),
    0,
  );
  expect(t).not.toMatch(/◆|to merge|human step|paused|stopped/);
});

test('status line: each attention part alone and all together', () => {
  const zero = { total: 4, doing: 1, review: 0, blocked: 0, todo: 2, done: 1, cancelled: 0 };
  expect(statusLine(slv({ counts: { ...zero, blocked: 2 } }), 0)).toContain('agents 2/3 │ ◆ 2 blocked │ 5h');
  expect(statusLine(slv({ counts: zero, heldPrs: [held(false), held(true)] }), 0)).toContain(
    'agents 2/3 │ 1 to merge │ 5h',
  );
  expect(statusLine(slv({ counts: zero, attentionItems: [doItem] }), 0)).toContain('agents 2/3 │ 1 human step │ 5h');
  expect(statusLine(slv({ counts: zero, attentionItems: [doItem, doItem] }), 0)).toContain('2 human steps');
  expect(
    statusLine(
      slv({
        counts: { ...zero, blocked: 2 },
        heldPrs: [held(false)],
        attentionItems: [doItem, { action: 'unblock', text: 'z' }],
      }),
      0,
    ),
  ).toContain('agents 2/3 │ ◆ 2 blocked · 1 to merge · 1 human step │ 5h');
});

test('status line: paused, stopped and running', () => {
  const zero = { total: 4, doing: 1, review: 0, blocked: 0, todo: 2, done: 1, cancelled: 0 };
  expect(statusLine(slv({ counts: zero, running: true, paused: true }), 0)).toContain('agents 2/3 │ ⏸ paused │ 5h');
  expect(statusLine(slv({ counts: zero, running: false, paused: false }), 0)).toContain('agents 2/3 │ ⏹ stopped │ 5h');
  expect(statusLine(slv({ counts: zero, running: true, paused: false }), 0)).not.toMatch(/⏸ paused|⏹/);
});

test('status line: dispatcher heartbeat states', () => {
  const t = (heartbeatAge: number, paused = false) => statusLine(slv({ heartbeatAge, paused, running: false }), 0);
  expect(t(-1)).toContain('⏹ stopped');
  expect(t(90)).not.toMatch(/⏹|⚠|⏸/);
  expect(t(91)).toContain('⚠ dispatcher stale 1m31s');
  expect(t(130)).toContain('⚠ dispatcher stale 2m10s');
  expect(t(10, true)).toContain('⏸ paused');
  expect(t(0)).not.toMatch(/⏹|⚠|⏸/);
});

test('status line: stale reading', () => {
  const t = (over: object) => statusLine(slv({ at: 100_000, ...over }), 100_000 + 30_000);
  expect(t({ stale: '' })).not.toContain('⚠ stale');
  expect(statusLine(slv({ at: 100_000 }), 130_001)).toMatch(/^⚠ stale · /);
  expect(t({ stale: 'gh failed' })).toMatch(/^⚠ stale · /);
});

test('status line: stale markers survive a narrow width', () => {
  const t = statusLine(slv({ at: 0, stale: 'x', heartbeatAge: 200, running: false }), 1000, 10);
  expect(t).toContain('⚠ stale');
  expect(t).toContain('⚠ dispatcher stale 3m20s');
});

test('status line: the attention segment and state marker survive a narrow width', () => {
  const v = slv({ running: false, heldPrs: [held(false)], attentionItems: [doItem] });
  const t = statusLine(v, 0, 20);
  expect(t).toContain('◆ 1 blocked · 1 to merge · 1 human step · ⏹ stopped');
  expect(t.split(' · ')[0]).not.toMatch(/[█▓▒░✗]/);
});

const row = (name: string, status: string, over: Record<string, unknown> = {}) => ({
  name,
  project: 'OPEN',
  status,
  stage: status,
  assignee: 'agent',
  info: '',
  stats: '',
  ...over,
});
const planView = (goal: string, milestones: string) => {
  const [open, old] = VIEW.projects as Record<string, unknown>[];
  return {
    ...VIEW,
    projects: [{ ...open, goal, milestones }, old],
    rows: [
      row('OPEN-1-a', 'blocked', { blockedReason: 'needs a key' }),
      row('OPEN-2-b', 'doing'),
      row('OPEN-3-c', 'done'),
      row('OPEN-4-d', 'done'),
      row('OTHER-1-z', 'todo', { project: 'OTHER' }),
    ],
  };
};

test('Projects tab: a table with every project, closed ones too, and asks to pick one', async ($, on) => {
  engine(on, () => DETAIL, [], [], planView('Ship it.', 'M1 first'));
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:projects' });
  expect(await side.find({ key: 'pick:OPEN' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /Pick a project/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /ID .*NAME .*STATUS .*PROGRESS/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /OLD.*done.*3\/3/ })).toBeDefined();
  expect(await side.find({ key: 'closed' })).toBeUndefined();
  await side.unmount();
});

test('Projects tab: selecting a project shows goal, milestones and its tasks by status with the blocked reason', async ($, on) => {
  engine(on, () => DETAIL, [], [], planView('Ship it.', 'M1 first'));
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:projects' });
  await side.press({ key: 'pick:OPEN' });
  expect(await side.find({ type: 'Text', text: /Pick a project/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: 'Ship it.' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: 'M1 first' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^blocked ─+ 1$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^doing ─+ 1$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^done ─+ 2$/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /^todo ─+/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /OPEN-1-a/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /needs a key/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /OTHER-1-z/ })).toBeUndefined();
  await side.unmount();
});

test('Projects tab: a project without plan text shows a no-plan note', async ($, on) => {
  engine(on, () => DETAIL, [], [], planView('', ''));
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:projects' });
  await side.press({ key: 'pick:OPEN' });
  expect(await side.find({ type: 'Text', text: 'no plan' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: 'Goal' })).toBeUndefined();
  await side.unmount();
});

const costView = (project: Record<string, unknown>) => {
  const [open, old] = VIEW.projects as Record<string, unknown>[];
  return { ...VIEW, projects: [{ ...open, ...project }, old] };
};
const detailCase = (
  title: string,
  project: Record<string, unknown>,
  present: RegExp[],
  absent: RegExp[] = [],
  cols = 30,
) =>
  test(`Project detail: ${title}`, async ($, on) => {
    engine(on, () => DETAIL, [], [], costView(project));
    await start($);
    const side = await $.ui.mount({ ...SIDEBAR, props: { ...SIDEBAR.props, bodyColumns: cols } });
    await side.press({ key: 'tab:projects' });
    await side.press({ key: 'pick:OPEN' });
    for (const re of present) expect(await side.find({ type: 'Text', text: re })).toBeDefined();
    for (const re of absent) expect(await side.find({ type: 'Text', text: re })).toBeUndefined();
    await side.unmount();
  });
detailCase(
  'shows spend against both budgets, and the estimate range, cost and waits',
  {
    cost: { usd: 4.5, maxUsd: 20, tokens: 1500000, maxTokens: 5000000, share: 0.2, perDay: [] },
    estimate: EST({ waits: 2 }),
  },
  [/spent \$4\.50 of \$20/, /tokens 1\.5M of 5M/, /time 1\.5–3h/, /cost \$3–8/, /waits 2/],
);
detailCase(
  'says no limit without budgets',
  { cost: { usd: 1, maxUsd: null, tokens: 10, maxTokens: null, share: null, perDay: [] }, estimate: null },
  [/of no limit/, /tokens 10 of no limit/],
  [/time /],
);
detailCase(
  'says no data yet with too little history',
  { estimate: EST({ noData: true, timeSeconds: null, usd: null }) },
  [/no data yet/],
);
detailCase(
  'shows no estimate for a paused project',
  { status: 'paused', estimate: EST() },
  [/spent \$/],
  [/time /, /cost \$3/],
);
detailCase(
  'shows no estimate for a done project',
  { status: 'done', estimate: EST() },
  [/spent \$/],
  [/time /, /cost \$3/],
);

// Project action buttons in the Projects tab detail.
const actionCase = (status: string, shown: string[]) =>
  test(`Project detail buttons: a ${status} project shows ${shown.join(', ') || 'none'}`, async ($, on) => {
    engine(on, () => DETAIL, [], [], costView({ status }));
    await start($);
    const side = await $.ui.mount(SIDEBAR);
    await side.press({ key: 'tab:projects' });
    await side.press({ key: 'pick:OPEN' });
    for (const a of ['approve', 'resume', 'pause', 'close', 'cancel'])
      expect(!!(await side.find({ key: `pact:${a}` }))).toBe(shown.includes(a));
    await side.unmount();
  });
actionCase('draft', ['approve', 'cancel']);
actionCase('planning', []);
actionCase('active', ['pause', 'close', 'cancel']);
actionCase('paused', ['resume', 'close', 'cancel']);

for (const [key, action] of [
  ['approve', 'approve'],
  ['resume', 'resume'],
  ['pause', 'pause'],
] as const)
  test(`Project detail: ${key} runs on the first press and shows the answer`, async ($, on) => {
    const status = key === 'approve' ? 'draft' : key === 'resume' ? 'paused' : 'active';
    engine(on, () => DETAIL, [], [], costView({ status }));
    actions.length = 0;
    ANSWER = `Open ${key} ok`;
    await start($);
    const side = await $.ui.mount(SIDEBAR);
    await side.press({ key: 'tab:projects' });
    await side.press({ key: 'pick:OPEN' });
    await side.press({ key: `pact:${key}` });
    expect(actions).toEqual([`project-action ${action} OPEN`]);
    expect(await side.find({ type: 'Text', text: `Open ${key} ok` })).toBeDefined();
    ANSWER = '';
    await side.unmount();
  });

for (const [key, label] of [
  ['close', 'Done'],
  ['cancel', 'Cancel'],
] as const)
  test(`Project detail: ${label} asks first, then runs, and an unconfirmed ask goes away`, async ($, on) => {
    engine(on, () => DETAIL, [], [], costView({ status: 'active' }));
    actions.length = 0;
    ANSWER = 'Open done';
    await start($);
    const side = await $.ui.mount(SIDEBAR);
    await side.press({ key: 'tab:projects' });
    await side.press({ key: 'pick:OPEN' });
    await side.press({ key: `pact:${key}` });
    expect(actions).toEqual([]);
    expect(await labels(side)).toContain(`${label}? Press to confirm`);
    await new Promise((r) => setTimeout(r, 600));
    expect(await labels(side)).not.toContain(`${label}? Press to confirm`);
    expect(await labels(side)).toContain(label);
    await side.press({ key: `pact:${key}` });
    await side.press({ key: `pact:${key}` });
    expect(actions).toEqual([`project-action ${key} OPEN`]);
    expect(await side.find({ type: 'Text', text: 'Open done' })).toBeDefined();
    ANSWER = '';
    await side.unmount();
  });

test('Project detail: a refusal of the command is shown under the buttons', async ($, on) => {
  engine(on, () => DETAIL, [], [], costView({ status: 'paused' }));
  actions.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'tab:projects' });
  await side.press({ key: 'pick:OPEN' });
  await side.press({ key: 'pact:resume' });
  expect(await side.find({ type: 'Text', text: /live agent/ })).toBeDefined();
  expect(await side.find({ key: 'pact:resume' })).toBeDefined();
  await side.unmount();
});

test('Done in the overlay shows its answer there and leaves the header line empty', async ($, on) => {
  engine(on, () => ({ ...DETAIL, kind: 'task', canDone: true }), [], []);
  actions.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'task:SF-0001-x' });
  const ui = await $.ui.mount(OVERLAY);
  await ui.press({ key: 'done' });
  await ui.press({ key: 'done-confirm' });
  expect(actions).toEqual(['done SF-0001-x']);
  expect(await ui.find({ type: 'Text', text: 'marked done' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: 'marked done' })).toBeUndefined();
  await ui.unmount();
  await side.unmount();
});

test('a header message expires after Pause, and a newer one is not cleared by an older timer', async ($, on) => {
  engine(on, () => DETAIL, [], []);
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  await side.press({ key: 'pause' });
  expect(await side.find({ type: 'Text', text: 'ok' })).toBeDefined();
  await new Promise((r) => setTimeout(r, 600));
  expect(await side.find({ type: 'Text', text: 'ok' })).toBeUndefined();
  // replacement: the second press lands 200ms into the first message's 300ms wait
  await side.press({ key: 'pause' });
  await new Promise((r) => setTimeout(r, 200));
  await side.press({ key: 'pause' });
  await new Promise((r) => setTimeout(r, 200));
  expect(await side.find({ type: 'Text', text: 'ok' })).toBeDefined();
  await new Promise((r) => setTimeout(r, 400));
  expect(await side.find({ type: 'Text', text: 'ok' })).toBeUndefined();
  await side.unmount();
});

test('Needs you row: ID, PR number and a cut dim title; the link in full when the host cannot open one; no number without a PR', async ($, on) => {
  const withPr = {
    text: 'SF-0021-held approved, held for you: merge it by hand',
    action: 'merge',
    kind: 'task',
    target: 'SF-0021-held',
    pr: 'https://github.com/o/r/pull/342',
    id: 'SF-0021',
    prNumber: '#342',
    title: 'approved, held for you: merge it by hand and then a very long explanation that must be cut',
  };
  const noPr = {
    ...withPr,
    target: 'SF-0022-x',
    id: 'SF-0022',
    pr: '',
    prNumber: '',
    title: 'review failed',
    action: 'review',
  };
  const project = {
    text: 'PRJ-1-long-project-name needs a decision',
    action: 'review',
    kind: 'project',
    target: 'PRJ-1-long-project-name',
    pr: '',
    id: 'PRJ-1',
    prNumber: '',
    title: 'needs a decision from you about the plan',
  };
  const items = [withPr, noPr, project];
  const opened: string[] = [];
  engine(on, () => DETAIL, opened, [], { ...VIEW, attention: items.map((i) => i.text), attentionItems: items });
  await start($);
  // wide: the title shows whole next to the number
  const wide = await $.ui.mount({ ...SIDEBAR, props: { ...SIDEBAR.props, bodyColumns: 120 } });
  expect(await wide.find({ type: 'Text', text: '  #342' })).toBeDefined();
  expect(await wide.find({ type: 'Text', text: `  ${withPr.title}` })).toBeDefined();
  expect(await wide.find({ type: 'Text', text: '  https://github.com/o/r/pull/342' })).toBeDefined();
  await wide.unmount();
  // narrow: ID and number stay whole, the title is cut with an ellipsis
  const side = await $.ui.mount({ ...SIDEBAR, props: { ...SIDEBAR.props, bodyColumns: 30 } });
  expect(await side.find({ key: `attn:task:SF-0021-held:${withPr.text}` })).toBeDefined();
  expect(await side.find({ type: 'Text', text: '  #342' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: `  ${withPr.title}` })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: '  approved, he…' })).toBeDefined();
  expect(await side.find({ type: 'Text', text: '  https://github.com/o/r/pull/342' })).toBeDefined();
  // no PR: the ID and the title, no number
  expect(await side.find({ key: `attn:task:SF-0022-x:${noPr.text}` })).toBeDefined();
  expect(await side.find({ type: 'Text', text: '  review failed' })).toBeDefined();
  // project row: the short ID, no PR number or link, the long name is not in the title
  expect(await side.find({ key: `attn:project:PRJ-1-long-project-name:${project.text}` })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /long-project-name/ })).toBeUndefined();
  expect(await side.find({ type: 'Text', text: /^  needs a decision/ })).toBeDefined();
  expect(await side.find({ type: 'Text', text: /#/ })).toBeDefined(); // only #342
  expect(await side.find({ type: 'Text', text: /#(?!342)/ })).toBeUndefined();
  await side.press({ key: `attn:task:SF-0021-held:${withPr.text}` });
  expect(opened).toContain('task-view');
  await side.unmount();
});

test('overview height: a tall window shows more tasks and up to 20 log lines', () => {
  const r = overviewRooms(80, 14, 12, true);
  expect(r.taskRows).toBe(12);
  expect(r.logLines).toBeGreaterThan(4);
  expect(r.logLines).toBeLessThanOrEqual(20);
  expect(overviewRooms(200, 14, 12, true).logLines).toBe(20);
});

test('overview height: a short window keeps at least 4 log lines and never more than fits', () => {
  const r = overviewRooms(30, 14, 12, true);
  expect(r.logLines).toBe(4);
  expect(r.taskRows).toBe(5);
  expect(overviewRooms(10, 14, 12, true)).toEqual({ taskRows: 3, logLines: 4 });
});

test('overview height: Needs you and Alerts shrink the lists by their height', () => {
  const plain = overviewRooms(60, 14, 20, true);
  const both = overviewRooms(60, 14 + 9 + 4, 20, true);
  expect(plain.taskRows + plain.logLines - (both.taskRows + both.logLines)).toBe(13);
  expect(both.logLines).toBeGreaterThanOrEqual(4);
});

const seven = (pct: number) => ({ kind: 'seven_day', percentUsed: pct, resetsAt: '' });
const five = { kind: 'five_hour', percentUsed: 5, resetsAt: '' };
const okBox = { memUsedMb: 800, memTotalMb: 2900, load: 1, cpus: 3, minFreeMb: 256, diskFreeMb: 80 * 1024 };

test('status line: each gauge shows only on the alert side of its threshold', () => {
  const t = (box: object) => statusLine(slv({ box: { ...okBox, ...box } }), 0);
  // mem: free = 2900 - used, shown below minFreeMb (256)
  expect(t({ memUsedMb: 2900 - 257 })).not.toContain('mem');
  expect(t({ memUsedMb: 2900 - 256 })).not.toContain('mem');
  expect(t({ memUsedMb: 2900 - 255 })).toContain('mem 2.6/2.8 GB');
  // cpu: load above the cpus
  expect(t({ load: 3 })).not.toContain('cpu');
  expect(t({ load: 3.1 })).toContain('cpu 3.1/3');
  // disk: below 50G by default
  expect(t({ diskFreeMb: 50 * 1024 })).not.toContain('disk');
  expect(t({ diskFreeMb: 50 * 1024 - 1 })).toContain('disk 49G');
  expect(t({ diskFreeMb: null })).toContain('disk ?');
  expect(statusLine(slv({ box: okBox }), 0)).not.toMatch(/mem|cpu|disk/);
});

test('status line: the 7d usage shows only above its threshold, the 5h usage always', () => {
  const t = (limits: object[], over: object = {}) => statusLine(slv({ limits, ...over }), 0);
  expect(t([five, seven(70)])).toMatch(/5h/);
  expect(t([five, seven(70)])).not.toContain('7d');
  expect(t([five, seven(71)])).toContain('7d');
  expect(t([five, seven(10)], { usageHold: '14:05 UTC' })).toContain('5h');
  expect(t([five, seven(10)], { usageHold: '14:05 UTC' })).toContain('⏸ usage hold until 14:05 UTC');
});

test('status line: thresholds come from the view; missing ones fall back to the defaults', () => {
  const st = { diskWarnMb: 1000, diskAlertMb: 500, usage7dPct: 10 };
  const lim = [five, seven(40)];
  expect(statusLine(slv({ limits: lim, statusLine: st, box: { ...okBox, diskFreeMb: 999 } }), 0)).toMatch(
    /7d.*disk 999MB/,
  );
  expect(statusLine(slv({ limits: lim, statusLine: st, box: { ...okBox, diskFreeMb: 1000 } }), 0)).not.toContain(
    'disk',
  );
  expect(statusLine(slv({ limits: lim, statusLine: { ...st, usage7dPct: 40 } }), 0)).not.toContain('7d');
  // a partial or absent section uses the defaults for the rest
  expect(statusLine(slv({ limits: lim, statusLine: { diskWarnMb: 1000 } }), 0)).not.toContain('7d');
  expect(statusLine(slv({ limits: [five, seven(71)], statusLine: {} }), 0)).toContain('7d');
});

test('status line: the disk gauge is red-toned below the alert threshold', () => {
  const box = (d: number) => boxLine({ ...okBox, diskFreeMb: d });
  expect(box(20 * 1024)).toBe('\u001b[33mdisk 20G\u001b[0m');
  expect(box(20 * 1024 - 1)).toBe('\u001b[31mdisk 19G\u001b[0m');
  expect(boxLine({ ...okBox, diskFreeMb: 800 }, { diskWarnMb: 1000, diskAlertMb: 900 })).toBe(
    '\u001b[31mdisk 800MB\u001b[0m',
  );
});

test('status line: with no factory reading the same alert rules apply with the default thresholds', async ($, on) => {
  const stale = { ...VIEW, state: 'none', box: { ...okBox, diskFreeMb: 10 * 1024 }, limits: [five, seven(50)] };
  engine(on, () => DETAIL, [], [], stale as never);
  usageLimits = [five, seven(50)];
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const last = statuses[statuses.length - 1] ?? '';
  await side.unmount();
  expect(last).toContain('5h');
  expect(last).not.toContain('7d');
  expect(last).toContain('disk 10G');
  expect(last).not.toContain('mem');
});

test('status line: an unreadable value prints ?, a real 0 prints 0', () => {
  const zero = { total: 0, doing: 0, review: 0, blocked: 0, todo: 0, done: 0, cancelled: 0 };
  const box = { memUsedMb: 800, memTotalMb: 2900, load: 1, cpus: 3, minFreeMb: 256, diskFreeMb: 90 * 1024 };
  // 0 stays 0
  const z = statusLine(
    slv({
      counts: zero,
      agents: { total: 0 },
      maxAgents: 0,
      limits: [{ kind: 'five_hour', percentUsed: 0, resetsAt: '' }],
      box,
    }),
    0,
  );
  expect(z).toContain('0/0 · agents 0/0 │ 5h ░░░░░ 0%');
  expect(z).not.toContain('?');
  // counts, agents and slots
  const c = statusLine(
    slv({ counts: { ...zero, done: null, total: Number.NaN }, agents: { total: undefined }, maxAgents: null }),
    0,
  );
  expect(c).toContain('?/? · agents ?/?');
  // usage windows: null, NaN and a missing five-hour window
  expect(statusLine(slv({ limits: [{ kind: 'five_hour', percentUsed: null, resetsAt: '' }] }), 0)).toContain('5h ?');
  expect(statusLine(slv({ limits: [{ kind: 'five_hour', percentUsed: Number.NaN, resetsAt: '' }] }), 0)).toContain(
    '5h ?',
  );
  expect(statusLine(slv({ limits: [{ kind: 'seven_day', percentUsed: 10, resetsAt: '' }] }), 0)).toContain('5h ?');
  const sd = statusLine(
    slv({
      limits: [
        { kind: 'five_hour', percentUsed: 5, resetsAt: '' },
        { kind: 'seven_day', percentUsed: null, resetsAt: '' },
      ],
    }),
    0,
  );
  expect(sd).toContain('7d ?');
  // gauges
  expect(statusLine(slv({ box: { ...box, memUsedMb: null } }), 0)).toContain('mem ?');
  expect(statusLine(slv({ box: { ...box, memTotalMb: 0 } }), 0)).toContain('mem ?');
  expect(statusLine(slv({ box: { ...box, load: Number.NaN } }), 0)).toContain('cpu ?');
  expect(statusLine(slv({ box: { ...box, cpus: null } }), 0)).toContain('cpu ?');
  expect(statusLine(slv({ box: { ...box, diskFreeMb: null } }), 0)).toContain('disk ?');
  expect(statusLine(slv({ box: { ...box, diskFreeMb: undefined } }), 0)).toContain('disk ?');
  expect(statusLine(slv({ box: { ...box, diskFreeMb: Number.NaN } }), 0)).toContain('disk ?');
  expect(statusLine(slv({ box: null }), 0)).toContain('mem ? · cpu ? · disk ?');
  // a real 0 free disk is an alert, not a ?
  expect(statusLine(slv({ box: { ...box, diskFreeMb: 0 } }), 0)).toContain('disk 0MB');
  expect(boxLine({ ...box, diskFreeMb: null })).toContain('disk ?');
  expect(statusLine(slv({ box }), 0)).not.toContain('?');
});

// --- the coloured status line ---
const STATUS_LINE = {
  plugin: 'sf',
  component: 'StatusLine',
  surface: 'terminal',
  props: { text: 'x', columns: 200 },
} as const;
const toneView = {
  ...VIEW,
  counts: { total: 6, doing: 1, review: 1, blocked: 1, todo: 1, done: 2, cancelled: 0 },
  agents: { total: 2, builders: 2, reviewers: 0, scouts: 0, resolvers: 0, planners: 0 },
  maxAgents: 3,
  paused: true,
  limits: [{ kind: 'five_hour', percentUsed: 95, resetsAt: '' }],
  box: { memUsedMb: 2500, memTotalMb: 2900, load: 1, cpus: 3, minFreeMb: 1536, diskFreeMb: 30_000 },
};
// The innermost Text that matches: the line is one outer Text (it truncates as a whole) holding one Text per part.
const colourOf = async (ui: any, text: RegExp) => (await ui.findAll({ type: 'Text', text })).at(-1)?.props.color;

test('statusParts: joined text equals the plain string, bar cells carry the stage tone', () => {
  const v = toneView as never;
  const parts = statusParts(v, 0, 200);
  expect(partsText(parts)).toBe(statusLine(v, 0, 200));
  const tone = (t: string) => parts.find((p) => p.text.includes(t))?.tone;
  expect(tone('▓')).toBe('working');
  expect(tone('▒')).toBe('working');
  expect(tone('✗')).toBe('attention');
  expect(tone('░')).toBe('dim');
  expect(tone('agents')).toBe('working');
  expect(tone('◆ 1 blocked')).toBe('attention');
  expect(tone('paused')).toBe('attention');
  expect(tone('5h')).toBe('alert');
  expect(tone('mem')).toBe('alert');
});

test('statusParts: usage 70-89% is yellow, healthy usage plain, an idle agent count plain', () => {
  const lim = (p: number) =>
    ({ ...(SL_VIEW as object), limits: [{ kind: 'five_hour', percentUsed: p, resetsAt: '' }] }) as never;
  expect(statusParts(lim(75), 0).find((p) => p.text.startsWith('5h'))?.tone).toBe('warn');
  expect(statusParts(lim(20), 0).find((p) => p.text.startsWith('5h'))?.tone).toBe('plain');
  const idle = { ...(SL_VIEW as object), agents: { total: 0 } } as never;
  expect(statusParts(idle, 0).find((p) => p.text.startsWith('agents'))?.tone).toBe('plain');
});

test('the StatusLine render draws each part in its tone; a colourless viewport keeps the plain text', async ($, on) => {
  engine(on, () => DETAIL, [], [], toneView);
  usageLimits = toneView.limits;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const ui = await $.ui.mount(STATUS_LINE);
  expect(await colourOf(ui, /agents 2\/3/)).toBe('blue');
  expect(await colourOf(ui, /blocked/)).toBe('magenta');
  expect(await colourOf(ui, /5h/)).toBe('red');
  await ui.unmount();
  await side.unmount();
});

test('statusParts: the work, the person and the resources are separate groups joined by │', () => {
  const parts = statusParts(toneView as never, 0, 200);
  const seps = parts.map((p) => p.sep).filter((x) => x === ' │ ');
  expect(seps.length).toBe(2);
  expect(partsText(parts)).toMatch(/agents 2\/3 │ ◆ 1 blocked.* │ 5h/);
});

test('the StatusLine render starts with the sf label and the plain pinned line is cleared once it draws', async ($, on) => {
  engine(on, () => DETAIL, [], [], toneView);
  usageLimits = toneView.limits;
  statuses.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const ui = await $.ui.mount(STATUS_LINE);
  expect(await ui.find({ type: 'Text', text: /^sf: $/ })).toBeTruthy();
  expect(statuses[statuses.length - 1]).toBeUndefined();
  await ui.unmount();
  await side.unmount();
});

test('a redraw is requested on the first reading, when the line changes, and not when it is unchanged', async ($, on) => {
  const v = structuredClone(toneView) as typeof toneView;
  engine(on, () => DETAIL, [], [], v);
  usageLimits = v.limits;
  invalidations.length = 0;
  await start($);
  const side = await $.ui.mount(SIDEBAR);
  const first = invalidations.length;
  expect(first).toBeGreaterThan(0);
  expect(invalidations.every((h) => h.includes('ui.render'))).toBe(true);
  await repoll($);
  await settle(); // same content: no redraw
  expect(invalidations.length).toBe(first);
  v.counts.blocked = 2; // the text changes ("◆ 2 blocked")
  await repoll($);
  await settle();
  expect(invalidations.length).toBe(first + 1);
  await repoll($);
  await settle();
  expect(invalidations.length).toBe(first + 1);
  v.paused = false; // only a tone changes (the paused marker goes: the line changes too)
  await repoll($);
  await settle();
  expect(invalidations.length).toBe(first + 2);
  await side.unmount();
});

test('a colourless viewport, or no parts, gets no coloured drawing (the plain string stays)', () => {
  const parts = statusParts(toneView as never, 0, 200);
  expect(colourParts({ isColorless: true }, parts)).toBeNull();
  expect(colourParts({}, parts)).toBe(parts);
  expect(colourParts(undefined, parts)).toBe(parts);
  expect(colourParts({}, [])).toBeNull();
});

test('a headless session (claude -p) opens no sidebar and never runs view.mjs', async ($, on) => {
  const opened: string[] = [];
  const ran: string[][] = [];
  engine(on, () => DETAIL, opened);
  runSpy = (a) => void ran.push(a);
  await $.session.start({ cwd: '/f', surface: 'terminal', isInteractive: false });
  runSpy = null;
  expect(opened).toEqual([]);
  expect(ran).toEqual([]);
});

test('polls never overlap: a poll asked for during a running one waits and runs once more', async ($, on) => {
  engine(on, () => DETAIL, []);
  let active = 0;
  let peak = 0;
  let runs = 0;
  runSpy = async (a) => {
    if (!a.includes('json')) return;
    runs++;
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 50));
    active--;
  };
  await start($);
  await repoll($); // the start's poll may still be running: this one is coalesced behind it
  await new Promise((r) => setTimeout(r, 250)); // the toggle's poll is not awaited
  runSpy = null;
  expect(peak).toBe(1);
  expect(runs).toBeGreaterThan(1);
});
