import type { EngineInterface } from 'claude-code';

import type { AddFormState, DispatcherView, ViewProject } from '../types';
import {
  CONFIRM_MS,
  COLOR,
  ICON,
  LIMIT_LABEL,
  NEXT,
  ATTENTION_GROUPS,
  PRIORITIES,
  age,
  agentsLine,
  cycle,
  fit,
  hot,
  isClosed,
  localDate,
  logParts,
  until,
} from './shared.ts';
import type { TabCtx } from './shared.ts';

// The Overview tab: agents and counts, plan usage, NEEDS YOU, alerts, the task list, held PRs, the add-a-task form, the log.
export function OverviewTab({
  after,
  ui,
  v,
  form,
  cols,
  rows,
  openItem,
  mergeHeld,
  submitForm,
  setView,
  setForm,
}: TabCtx) {
  const { Box, Text, Button, TextInput } = ui;
  const c = v.counts;

  // Progress bar: each stage at least one cell when present.
  const bw = Math.max(10, cols - 11);
  const cell = (n: number) => (n > 0 ? Math.max(1, Math.floor((n * bw) / Math.max(1, c.total))) : 0);
  const cDone = cell(c.done),
    cReview = cell(c.review),
    cDoing = cell(c.doing),
    cBlocked = cell(c.blocked);
  const cTodo = Math.max(0, bw - cDone - cReview - cDoing - cBlocked);
  const seg = (n: number, color: string, ch: string) => (n > 0 ? <Text color={color}>{ch.repeat(n)}</Text> : null);
  const counts = (['doing', 'review', 'blocked', 'todo'] as const)
    .filter((s) => c[s] > 0)
    .map((s) => `${c[s]} ${s}`)
    .join(' · ');
  const visible = v.rows.filter((r) => r.status !== 'cancelled' && r.status !== 'done');
  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor((cols * 2) / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const room = Math.max(3, rows - 24 - (v.showAllAttention ? v.attention.length : Math.min(3, v.attention.length)));
  const inProgress = visible.filter((r) => r.status === 'doing' || r.status === 'review');
  const upcoming = visible.filter((r) => r.status === 'blocked' || r.status === 'todo').slice(0, NEXT);
  const shown = [...inProgress, ...upcoming].slice(0, Math.max(room, inProgress.length));
  return (
    <Box flexDirection="column">
      <Text dimColor>{fit(agentsLine(v), cols)}</Text>
      <Text>
        {c.total > 0 && seg(cDone, 'green', '█')}
        {c.total > 0 && seg(cReview, 'yellow', '█')}
        {c.total > 0 && seg(cDoing, 'cyan', '█')}
        {c.total > 0 && seg(cBlocked, 'red', '█')}
        {c.total > 0 && seg(cTodo, 'gray', '░')}
        {c.total > 0 ? ' ' : ''}
        {c.done}/{c.total}
      </Text>
      <Text dimColor>{fit(counts, cols)}</Text>
      <Text> </Text>

      <Box flexDirection="column">
        {v.limits.length === 0 ? (
          <Text dimColor>plan usage: no reading yet</Text>
        ) : (
          v.limits.map((l) => {
            const pct = Math.max(0, Math.min(100, l.percentUsed));
            const lw = Math.max(6, cols - 16);
            const filled = Math.round((pct * lw) / 100);
            const reset = l.resetsAt ? until(l.resetsAt, Date.now()) : '';
            return (
              <Text>
                <Text dimColor>{(LIMIT_LABEL[l.kind] ?? l.kind).padEnd(3)}</Text>
                <Text color={hot(pct)}>{'█'.repeat(filled)}</Text>
                <Text dimColor>{'░'.repeat(lw - filled)}</Text> {String(Math.round(pct)).padStart(3)}%
                <Text dimColor>{reset ? ` ↻${reset}` : ''}</Text>
              </Text>
            );
          })
        )}
      </Box>
      <Text> </Text>

      {v.attention.length > 0 ? (
        <Box flexDirection="column">
          <Text>
            <Text bold color="yellow">
              NEEDS YOU
            </Text>
            <Text color="yellow" bold>
              {' '}
              [{v.attention.length}]
            </Text>
          </Text>
          {ATTENTION_GROUPS.map(([action, label]) => {
            const items = (v.showAllAttention ? v.attentionItems : v.attentionItems.slice(0, 3)).filter(
              (a) => a.action === action,
            );
            if (items.length === 0) return null;
            return (
              <Box key={`attn-group:${action}`} flexDirection="column">
                <Text dimColor>
                  {label} ({items.length})
                </Text>
                {items.map((a) =>
                  a.target ? (
                    <Button
                      key={`attn:${a.kind}:${a.target}:${a.text}`}
                      plain
                      onPress={() => openItem(a.kind as 'task' | 'project', a.target)}
                    >
                      {fit(`! ${a.text}${a.pr ? ` · ${a.pr}` : ''}`, cols)}
                    </Button>
                  ) : (
                    <Text>
                      <Text color="yellow">!</Text> {fit(a.text, cols - 2)}
                    </Text>
                  ),
                )}
              </Box>
            );
          })}
          {v.attention.length > 3 && (
            <Button
              key="attention"
              hotkey="a"
              onPress={() => setView((s) => ({ ...s, showAllAttention: !s.showAllAttention }))}
            >
              {v.showAllAttention ? 'a show less' : `a +${v.attention.length - 3} more`}
            </Button>
          )}
        </Box>
      ) : (
        <Text dimColor>✓ nothing needs you</Text>
      )}
      {v.notes.map((n) => (
        <Text dimColor>{fit(`~ ${n}`, cols)}</Text>
      ))}
      <Text> </Text>
      {v.alerts.map((a, i) => (
        <Button
          key={v.alerts.findIndex((o) => o.task === a.task) === i ? `alert:${a.task}` : `alert:${a.task}:${a.kind}`}
          label={fit(`${a.message} · ${age(Math.max(0, (Date.now() - a.at) / 1000))}`, cols)}
          plain
          onPress={() => openItem('task', a.task)}
        />
      ))}
      {v.alerts.length > 0 && (
        <Button key="alerts-clear" label="Clear" plain onPress={() => setView((s) => ({ ...s, alerts: [] }))} />
      )}
      <Text dimColor>{fit(`  ${'STAGE'.padEnd(7)} ${'TASK'.padEnd(namew)}${infow >= 8 ? ' STATE' : ''}`, cols)}</Text>
      {shown.map((r) => {
        const wide = infow >= 32 && r.stats !== '' && r.status !== 'blocked' && r.status !== 'todo';
        const info = fit(wide ? `${r.info}${r.info ? ' · ' : ''}${r.stats}` : r.info, infow);
        return (
          <Button key={`task:${r.name}`} plain onPress={() => openItem('task', r.name)}>
            <Text color={COLOR[r.stage] ?? 'gray'}>
              {ICON[r.stage] ?? '○'} {r.stage.padEnd(7)}
            </Text>{' '}
            {fit(r.name, namew).padEnd(namew)}{' '}
            <Text color={r.status === 'blocked' ? 'red' : undefined} dimColor={r.status !== 'blocked'}>
              {infow >= 8 ? info : ''}
            </Text>
          </Button>
        );
      })}
      {visible.length > shown.length && <Text dimColor> +{visible.length - shown.length} more waiting</Text>}
      {v.heldPrs.length > 0 && (
        <Box flexDirection="column">
          <Text> </Text>
          <Text bold>Held PRs ({v.heldPrs.length})</Text>
          {v.heldPrs.map((hp) => (
            <Box key={`held:${hp.task}`} flexDirection="column">
              <Button key={`held-open:${hp.task}`} plain onPress={() => openItem('task', hp.task)}>
                {fit(hp.task, cols)}
              </Button>
              <Text dimColor>
                {fit(`  CI ${hp.ci || '?'} · ${hp.verdict} · ${hp.why}${hp.pr ? ` · ${hp.pr}` : ''}`, cols)}
              </Text>
              {hp.queued ? (
                <Text color="green"> merge queued</Text>
              ) : v.mergeConfirm === hp.task ? (
                <Button
                  key={`merge-confirm:${hp.task}`}
                  label={`Merge ${hp.task}? Click to confirm`}
                  onPress={() => mergeHeld(hp.task)}
                />
              ) : (
                <Button
                  key={`merge:${hp.task}`}
                  label="MERGE"
                  onPress={() => {
                    void setView((s) => ({ ...s, mergeConfirm: hp.task }));
                    void after(CONFIRM_MS, () =>
                      setView((s) => (s.mergeConfirm === hp.task ? { ...s, mergeConfirm: '' } : s)),
                    );
                  }}
                />
              )}
              {v.mergeNotice[hp.task] ? (
                <Text color={hp.queued ? 'green' : 'yellow'}>{fit(v.mergeNotice[hp.task] as string, cols)}</Text>
              ) : null}
            </Box>
          ))}
        </Box>
      )}
      <Text> </Text>
      <Box flexDirection="column">
        <Button
          key="add-toggle"
          label={form.open ? '▾ Add a task' : '▸ Add a task'}
          plain
          onPress={() => setForm((s) => ({ ...s, open: !s.open }))}
        />
        {form.open && (
          <Box flexDirection="column">
            <Text dimColor>
              {fit('Title, description, project (or ad hoc), priority. Overlap and merge: /sf:task:add.', cols)}
            </Text>
            <TextInput
              key="add-title"
              placeholder="title"
              value={form.title}
              onChange={(t: string) => setForm((s) => ({ ...s, title: t }))}
              onSubmit={() => submitForm()}
            />
            <TextInput
              key="add-description"
              placeholder="description"
              value={form.description}
              onChange={(t: string) => setForm((s) => ({ ...s, description: t }))}
              onSubmit={() => submitForm()}
            />
            <Button
              key="add-project"
              label={`project: ${form.project || 'ad hoc'}`}
              onPress={() =>
                setForm((s) => ({
                  ...s,
                  project: cycle(
                    ['', ...v.projects.filter((p) => p.id && !isClosed(p.status)).map((p) => p.id)],
                    s.project,
                  ),
                }))
              }
            />
            {form.project === '' && (
              <Button
                key="add-priority"
                label={`priority: ${form.priority || 'default'}`}
                onPress={() => setForm((s) => ({ ...s, priority: cycle(PRIORITIES, s.priority) }))}
              />
            )}
            <Button key="add-submit" label={form.busy ? 'Adding…' : 'Add task'} onPress={() => submitForm()} />
            {form.notice !== '' && <Text color={form.failed ? 'red' : 'green'}>{fit(form.notice, cols)}</Text>}
          </Box>
        )}
      </Box>
      <Text> </Text>
      {v.logTail.length > 0 && <Text> </Text>}
      {v.logTail.slice(-4).map((l, i) => {
        const p = logParts(
          l,
          v.rows.map((r) => r.name),
          localDate(),
        );
        const tail = `] ${p.text}`;
        const head = `[${p.stamp}${p.id ? ' ' : ''}`;
        const room = Math.max(1, cols - head.length - p.id.length);
        return (
          <Box key={`log:${i}`}>
            <Text dimColor>{head}</Text>
            {p.id && p.name ? (
              <Button key={`log:${i}:${p.name}`} plain onPress={() => openItem('task', p.name)}>
                {p.id}
              </Button>
            ) : (
              <Text dimColor>{p.id}</Text>
            )}
            <Text dimColor>{fit(tail, room)}</Text>
          </Box>
        );
      })}
    </Box>
  );
}
