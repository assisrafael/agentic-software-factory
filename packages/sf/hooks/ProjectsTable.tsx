import type { EngineInterface } from 'claude-code';

import type { DispatcherView, ViewProject } from '../types';
import { PROJECT_ICON, age, colorOf, estimateText, fit, isClosed, look } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';

// The projects table with progress, estimates and the closed-projects toggle; shared by the Overview and Projects tabs.
export function ProjectsTable({ ui, v, cols, openItem, setView }: TabCtx) {
  const { Box, Text, Button } = ui;
  const closedCount = v.projects.filter((p) => isClosed(p.status)).length;
  const projs = v.projects.filter((p) => !isClosed(p.status) || v.showClosed || p.counts.total > p.counts.done);
  return (
    <Box flexDirection="column">
      {projs.length > 0 && (
        <Box flexDirection="column">
          {sectionHeader(ui, cols, 'Projects', projs.length)}
          {(() => {
            // A bordered table spanning the pane: status icon + ID | P (priority icon) | progress bar + done/total | STATE (activity;
            // the status is the icon). The progress bar is dropped when STATE would get too narrow.
            const idw = Math.max(2, ...projs.map((p) => (p.id || p.name).length));
            const dw = Math.max(4, ...projs.map((p) => `${p.counts.done}/${p.counts.total}`.length));
            const c1 = 2 + idw;
            const fixed = 5 + 8 + c1 + 1; // five vertical bars, the cells' padding, the ID and P cells
            // the STATE text of a project: its activity, then its estimate (activity alone when there is none)
            const stateOf = (p: ViewProject) => {
              const pc = p.counts;
              const parts = isClosed(p.status)
                ? [`${p.status === 'done' ? 'took' : 'cancelled ·'} ${age(p.workSeconds)}`]
                : [
                    p.planning !== '' ? `planner · ${p.planning}` : p.status === 'planning' ? 'planner queued' : '',
                    pc.doing + pc.review ? `${pc.doing + pc.review} active` : '',
                    pc.blocked ? `${pc.blocked} blocked` : '',
                  ].filter(Boolean);
              const activity = parts.join(' · ');
              const est = estimateText(p.status, p.estimate);
              return { activity, est, full: [activity, est].filter(Boolean).join(' · ') };
            };
            const states = projs.map((p) => stateOf(p));
            const wantState = Math.max(0, ...states.map((s) => s.full.length));
            // the done/total label is drawn inside the bar, centered; below 4 spare cells the bar becomes a plain DONE column
            let barw = Math.min(12, Math.max(0, cols - fixed - 18));
            if (barw < dw + 2) barw = 0;
            // the progress bar gives way before the estimate does: without it STATE gets the room
            if (barw > 0 && cols - fixed - barw < wantState && cols - fixed - dw >= wantState) barw = 0;
            const c3 = barw || dw;
            const c4 = Math.max(0, cols - fixed - c3);
            const line = (l: string, m: string, r: string) => (
              <Text dimColor>
                {l}
                {'─'.repeat(c1 + 2)}
                {m}
                {'─'.repeat(3)}
                {m}
                {'─'.repeat(c3 + 2)}
                {m}
                {'─'.repeat(c4 + 2)}
                {r}
              </Text>
            );
            const bar = <Text dimColor>│</Text>;
            return (
              <Box flexDirection="column">
                {line('┌', '┬', '┐')}
                <Text
                  dimColor
                >{`│ ${'ID'.padEnd(c1)} │ P │ ${(barw >= 8 ? 'PROGRESS' : 'DONE').padStart(Math.floor((c3 + (barw >= 8 ? 8 : 4)) / 2)).padEnd(c3)} │ ${'STATE'.padEnd(c4)} │`}</Text>
                {line('├', '┼', '┤')}
                {projs.map((p, i) => {
                  const pc = p.counts;
                  const si = PROJECT_ICON[p.status] ?? { icon: '▸', status: 'todo' };
                  // priority as an icon: critical ▲ red, high ▲ yellow, low ▽ dim, medium blank
                  const prio =
                    p.priority === 'critical'
                      ? { icon: '▲', status: 'blocked' }
                      : p.priority === 'high'
                        ? { icon: '▲', status: 'waiting' }
                        : p.priority === 'low'
                          ? { icon: '▽', status: 'todo' }
                          : { icon: ' ', status: 'todo' };
                  // the estimate is dropped whole when activity + estimate would not fit the cell
                  const { activity, est, full } = states[i]!;
                  // a flagged estimate (no data, waiting, over budget) beats the activity when only one fits
                  const flagged = /[a-z]{4}|!/.test(est);
                  const state = full.length <= c4 ? full : flagged && est.length <= c4 ? est : activity;
                  const filled = pc.total > 0 ? Math.round((pc.done / pc.total) * barw) : 0;
                  const label = `${pc.done}/${pc.total}`;
                  const lpad = Math.max(0, Math.floor((barw - label.length) / 2));
                  const cells = (' '.repeat(lpad) + label).padEnd(barw);
                  const row = (
                    <Text>
                      {bar} <Text {...look(si.status)}>{si.icon}</Text> {(p.id || p.name).padEnd(idw)} {bar}{' '}
                      <Text {...look(prio.status)}>{prio.icon}</Text> {bar}{' '}
                      {barw > 0 ? (
                        <Text>
                          <Text backgroundColor={colorOf('doing')} color="black">
                            {cells.slice(0, filled)}
                          </Text>
                          <Text backgroundColor="gray" color="white">
                            {cells.slice(filled)}
                          </Text>
                        </Text>
                      ) : (
                        label.padStart(dw)
                      )}{' '}
                      {bar} <Text dimColor>{fit(state, c4).padEnd(c4)}</Text> {bar}
                    </Text>
                  );
                  return p.id ? (
                    <Button key={`project:${p.id}`} plain onPress={() => openItem('project', p.id)}>
                      {row}
                    </Button>
                  ) : (
                    row
                  );
                })}
                {line('└', '┴', '┘')}
              </Box>
            );
          })()}
        </Box>
      )}
      {closedCount > 0 && (
        <Button
          key="closed"
          label={v.showClosed ? 'Hide closed projects' : 'Show closed projects'}
          onPress={() => setView((s) => ({ ...s, showClosed: !s.showClosed }))}
        />
      )}
    </Box>
  );
}
