import type { EngineInterface } from 'claude-code';

import type { AttentionItem, DispatcherView, ViewProject } from '../types';
import {
  CONFIRM_MS,
  ORANGE,
  colorOf,
  look,
  ICON,
  ATTENTION_GROUPS,
  age,
  fit,
  isClosed,
  overviewRooms,
  localDate,
  logParts,
  nextStep,
  overallEstimateText,
} from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';
import { ProjectsTable } from './ProjectsTable.tsx';

// One Needs you row: `! ID  #PR  title`. The ID opens the task (or project); the PR number is a button only when the
// host can open a link, which it cannot (the UI only opens panes), so the full link follows as plain text. The ID and
// the number are never cut: the dim title takes what is left.
function AttentionRow(ctx: TabCtx & { a: AttentionItem; keyPrefix?: string }) {
  const { ui, cols, openItem, a, keyPrefix = 'attn' } = ctx;
  const { Box, Text, Button } = ui;
  if (!a.target)
    return (
      <Text>
        <Text {...look('waiting')}>!</Text> {fit(a.text, cols - 2)}
      </Text>
    );
  const head = `! ${a.id}${a.prNumber ? `  ${a.prNumber}` : ''}`;
  const room = Math.max(0, cols - head.length - 2);
  return (
    <Box flexDirection="column">
      <Box>
        <Button
          key={`${keyPrefix}:${a.kind}:${a.target}:${a.text}`}
          plain
          onPress={() => openItem(a.kind as 'task' | 'project', a.target)}
        >
          {`! ${a.id}`}
        </Button>
        {a.prNumber && <Text>{`  ${a.prNumber}`}</Text>}
        {room > 1 && <Text dimColor>{`  ${fit(a.title, room)}`}</Text>}
      </Box>
      {a.pr && <Text dimColor>{`  ${a.pr}`}</Text>}
    </Box>
  );
}

// The Overview tab: stage counters, NEXT, alerts, the task list, held PRs, the add-a-task form, the log.
export function OverviewTab(ctx: TabCtx) {
  const { after, ui, v, cols, rows, openItem, mergeHeld, fillPrompt, setView } = ctx;
  const { Box, Text, Button } = ui;
  const c = v.counts;

  const openIdeas = v.ideas?.open ?? 0;
  const counts = [
    ...(['doing', 'review', 'blocked', 'todo'] as const).filter((s) => c[s] > 0).map((s) => `${c[s]} ${s}`),
    ...(openIdeas > 0 ? [`${openIdeas} ${openIdeas === 1 ? 'idea' : 'ideas'}`] : []),
  ].join(' · ');
  const pending = c.doing + c.review + c.blocked + c.todo;
  const est = overallEstimateText(pending, v.estimate?.all);
  // beside the counter when both fit, else on a line of its own
  const sideBySide = est !== '' && counts !== '' && counts.length + 3 + est.length <= cols;
  const visible = v.rows.filter((r) => r.status !== 'cancelled' && r.status !== 'done');
  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor((cols * 2) / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const inProgress = visible.filter((r) => r.status === 'doing' || r.status === 'review');
  const waiting = visible.filter((r) => r.status === 'blocked' || r.status === 'todo');
  const projs = v.projects.filter((p) => !isClosed(p.status) || p.counts.total > p.counts.done);
  const attnItems = v.showAllAttention ? v.attentionItems : v.attentionItems.slice(0, 3);
  const attnLines =
    v.attention.length === 0
      ? 0
      : 1 + // header
        (v.attentionItems[0] ? 3 + (v.attentionItems[0].pr ? 1 : 0) : 0) + // Next: row, PR line, command, Open
        ATTENTION_GROUPS.reduce((n, [action]) => {
          const items = attnItems.filter((a) => a.action === action);
          return n + (items.length ? 1 + items.reduce((m, a) => m + 1 + (a.pr ? 1 : 0), 0) : 0);
        }, 0) +
        (v.attention.length > 3 ? 1 : 0);
  const fixedLines =
    1 + // counts
    (est !== '' && !sideBySide ? 1 : 0) +
    1 + // blank
    (projs.length > 0 ? 5 + projs.length + 1 : 1) + // Projects header, table frame, rows
    attnLines +
    v.notes.length +
    (v.attention.length > 0 || v.notes.length > 0 ? 1 : 0) +
    (v.alerts.length > 0 ? v.alerts.length + 3 : 0) + // header, Clear, blank
    v.heldPrs.reduce((n, hp) => n + 4 + (v.mergeNotice[hp.task] ? 1 : 0), v.heldPrs.length > 0 ? 2 : 0);
  const { taskRows: room, logLines: logRoom } = overviewRooms(
    rows,
    fixedLines,
    inProgress.length + waiting.length,
    v.logTail.length > 0,
  );
  const shown = [...inProgress, ...waiting].slice(0, Math.max(room, inProgress.length));
  // Next: the first attention item (the list's own order) with the command or button for it.
  const first = v.attentionItems[0];
  const step = first ? nextStep(first) : null;
  return (
    <Box flexDirection="column">
      <Text dimColor>{fit(sideBySide ? `${counts} · ${est}` : counts, cols)}</Text>
      {est !== '' && !sideBySide && <Text dimColor>{fit(est, cols)}</Text>}
      <Text> </Text>
      <ProjectsTable {...ctx} />
      <Text> </Text>

      {v.attention.length > 0 ? (
        <Box flexDirection="column">
          {sectionHeader(ui, cols, 'Needs you', v.attention.length, 'yellow')}
          {first && step && (
            <Box flexDirection="column">
              <Text color={ORANGE}>Next:</Text>
              <AttentionRow {...ctx} a={first} keyPrefix="next" />
              {step.command !== '' && (
                <Button key="next-command" plain onPress={() => fillPrompt(step.command)}>
                  {fit(`  ${step.command}`, cols)}
                </Button>
              )}
              {step.opens && (
                <Button
                  key="next-open"
                  label={first.pr ? `Open ${first.target} · ${first.pr}` : `Open ${first.target}`}
                  onPress={() => openItem('task', first.target)}
                />
              )}
            </Box>
          )}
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
                {items.map((a) => (
                  <AttentionRow key={`attn-row:${a.kind}:${a.target}:${a.text}`} {...ctx} a={a} />
                ))}
              </Box>
            );
          })}
          {v.attention.length > 3 && (
            <Button
              key="attention"
              hotkey="a"
              onPress={() =>
                setView((s) => ({
                  ...s,
                  showAllAttention: !s.showAllAttention,
                }))
              }
            >
              {v.showAllAttention ? 'a show less' : `a +${v.attention.length - 3} more`}
            </Button>
          )}
        </Box>
      ) : null}
      {v.notes.map((n) => (
        <Text dimColor>{fit(`~ ${n}`, cols)}</Text>
      ))}
      {(v.attention.length > 0 || v.notes.length > 0) && <Text> </Text>}
      {v.alerts.length > 0 && (
        <Box flexDirection="column">
          {sectionHeader(ui, cols, 'Alerts', v.alerts.length, 'red')}
          {v.alerts.map((a, i) => (
            <Button
              key={v.alerts.findIndex((o) => o.task === a.task) === i ? `alert:${a.task}` : `alert:${a.task}:${a.kind}`}
              label={fit(`${a.message} · ${age(Math.max(0, (Date.now() - a.at) / 1000))}`, cols)}
              plain
              onPress={() => openItem('task', a.task)}
            />
          ))}
          <Button key="alerts-clear" label="Clear" plain onPress={() => setView((s) => ({ ...s, alerts: [] }))} />
          <Text> </Text>
        </Box>
      )}
      {sectionHeader(ui, cols, 'Tasks', visible.length)}
      <Text dimColor>{fit(`  ${'STAGE'.padEnd(7)} ${'TASK'.padEnd(namew)}${infow >= 8 ? ' STATE' : ''}`, cols)}</Text>
      {shown.map((r) => {
        const wide = infow >= 32 && r.stats !== '' && r.status !== 'blocked' && r.status !== 'todo';
        const info = fit(wide ? `${r.info}${r.info ? ' · ' : ''}${r.stats}` : r.info, infow);
        return (
          <Button key={`task:${r.name}`} plain onPress={() => openItem('task', r.name)}>
            <Text {...look(r.stage)}>
              {ICON[r.stage] ?? '○'} {r.stage.padEnd(7)}
            </Text>{' '}
            {fit(r.name, namew).padEnd(namew)}{' '}
            <Text {...look(r.status === 'blocked' ? 'blocked' : 'todo')}>{infow >= 8 ? info : ''}</Text>
          </Button>
        );
      })}
      {visible.length > shown.length && <Text dimColor> +{visible.length - shown.length} more waiting</Text>}
      {v.heldPrs.length > 0 && (
        <Box flexDirection="column">
          <Text> </Text>
          {sectionHeader(ui, cols, 'Held PRs', v.heldPrs.length)}
          {v.heldPrs.map((hp) => (
            <Box key={`held:${hp.task}`} flexDirection="column">
              <Button key={`held-open:${hp.task}`} plain onPress={() => openItem('task', hp.task)}>
                {fit(hp.task, cols)}
              </Button>
              <Text dimColor>
                {fit(`  CI ${hp.ci || '?'} · ${hp.verdict} · ${hp.why}${hp.pr ? ` · ${hp.pr}` : ''}`, cols)}
              </Text>
              {hp.queued ? (
                <Text {...look('doing')}> merge queued</Text>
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
                <Text color={colorOf(hp.queued ? 'doing' : 'waiting')}>
                  {fit(v.mergeNotice[hp.task] as string, cols)}
                </Text>
              ) : null}
            </Box>
          ))}
        </Box>
      )}
      <Text> </Text>
      <Text> </Text>
      {v.logTail.length > 0 && <Text> </Text>}
      {v.logTail.length > 0 && sectionHeader(ui, cols, 'Log')}
      {v.logTail.slice(-logRoom).map((l, i) => {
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
