import type { EngineInterface } from 'claude-code';

import type { DispatcherView, ViewProject } from '../types';
import {
  CONFIRM_MS,
  ORANGE,
  colorOf,
  look,
  ICON,
  NEXT,
  ATTENTION_GROUPS,
  age,
  agentsLine,
  fit,
  localDate,
  logParts,
  nextStep,
  overallEstimateText,
} from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';

// The Overview tab: agents and counts, NEEDS YOU, alerts, the task list, held PRs, the add-a-task form, the log.
export function OverviewTab({ after, ui, v, cols, rows, openItem, mergeHeld, fillPrompt, setView }: TabCtx) {
  const { Box, Text, Button } = ui;
  const c = v.counts;

  // Progress bar: each stage at least one cell when present.
  const bw = Math.max(10, cols - 11);
  const cell = (n: number) => (n > 0 ? Math.max(1, Math.floor((n * bw) / Math.max(1, c.total))) : 0);
  const cDone = cell(c.done),
    cReview = cell(c.review),
    cDoing = cell(c.doing),
    cBlocked = cell(c.blocked);
  const cTodo = Math.max(0, bw - cDone - cReview - cDoing - cBlocked);
  const seg = (n: number, status: string, ch: string) => (n > 0 ? <Text {...look(status)}>{ch.repeat(n)}</Text> : null);
  // Finished share of all non-cancelled tasks (counts.total already leaves cancelled ones out).
  const pct = c.total > 0 ? Math.round((c.done / c.total) * 100) : 0;
  const pctLabel = ` ${pct}% done`;
  const pw = Math.max(1, cols - pctLabel.length);
  const pFilled = c.total > 0 ? Math.min(pw, Math.round((c.done / c.total) * pw)) : 0;
  const counts = (['doing', 'review', 'blocked', 'todo'] as const)
    .filter((s) => c[s] > 0)
    .map((s) => `${c[s]} ${s}`)
    .join(' · ');
  const pending = c.doing + c.review + c.blocked + c.todo;
  const est = overallEstimateText(pending, v.estimate?.all);
  // beside the counter when both fit, else on a line of its own
  const sideBySide = est !== '' && counts !== '' && counts.length + 3 + est.length <= cols;
  const visible = v.rows.filter((r) => r.status !== 'cancelled' && r.status !== 'done');
  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor((cols * 2) / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const room = Math.max(3, rows - 24 - (v.showAllAttention ? v.attention.length : Math.min(3, v.attention.length)));
  const inProgress = visible.filter((r) => r.status === 'doing' || r.status === 'review');
  const upcoming = visible.filter((r) => r.status === 'blocked' || r.status === 'todo').slice(0, NEXT);
  const shown = [...inProgress, ...upcoming].slice(0, Math.max(room, inProgress.length));
  // Status grid: one block per non-cancelled task, stable order (project, then name = task number).
  const gridRows = v.rows
    .filter((r) => r.status !== 'cancelled')
    .sort((a, b) => a.project.localeCompare(b.project) || a.name.localeCompare(b.name));
  const perRow = Math.max(1, Math.floor(cols / 2));
  const gridLines: (typeof gridRows)[] = [];
  for (let i = 0; i < gridRows.length; i += perRow) gridLines.push(gridRows.slice(i, i + perRow));
  const gridCount = (s: string) => gridRows.filter((r) => r.status === s).length;
  // Next: the first attention item (the list's own order) with the command or button for it.
  const first = v.attentionItems[0];
  const step = first ? nextStep(first) : null;
  const nextSection = (
    <Box flexDirection="column">
      {sectionHeader(ui, cols, 'Next')}
      {first && step ? (
        <Box flexDirection="column">
          <Text color={ORANGE}>{fit(`! ${first.text}`, cols)}</Text>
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
      ) : (
        <Text dimColor>Nothing needs you</Text>
      )}
      <Text> </Text>
    </Box>
  );
  return (
    <Box flexDirection="column">
      {nextSection}
      <Text>
        <Text {...look('doing')}>{'█'.repeat(pFilled)}</Text>
        <Text dimColor>{'░'.repeat(pw - pFilled)}</Text>
        {pctLabel}
      </Text>
      <Text dimColor>{fit(agentsLine(v), cols)}</Text>
      <Text>
        {c.total > 0 && seg(cDone, 'done', '█')}
        {c.total > 0 && seg(cReview, 'review', '█')}
        {c.total > 0 && seg(cDoing, 'doing', '█')}
        {c.total > 0 && seg(cBlocked, 'blocked', '█')}
        {c.total > 0 && seg(cTodo, 'todo', '░')}
        {c.total > 0 ? ' ' : ''}
        {c.done}/{c.total}
      </Text>
      <Text dimColor>{fit(sideBySide ? `${counts} · ${est}` : counts, cols)}</Text>
      {est !== '' && !sideBySide && <Text dimColor>{fit(est, cols)}</Text>}
      <Text> </Text>
      {gridLines.map((line, i) => (
        <Box key={`gridrow:${i}`}>
          {line.map((r) => (
            <Button key={`grid:${r.name}`} plain onPress={() => openItem('task', r.name)}>
              <Text {...look(r.status)}>{'■ '}</Text>
            </Button>
          ))}
        </Box>
      ))}
      {gridRows.length > 0 && (
        <Text>
          {(['done', 'doing', 'review', 'blocked', 'todo'] as const).map((s) => (
            <Text {...look(s)}>{`■ ${gridCount(s)} ${s}  `}</Text>
          ))}
        </Text>
      )}
      <Text> </Text>

      {v.attention.length > 0 ? (
        <Box flexDirection="column">
          {sectionHeader(ui, cols, 'Attention', v.attention.length, 'yellow')}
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
                      <Text {...look('waiting')}>!</Text> {fit(a.text, cols - 2)}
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
