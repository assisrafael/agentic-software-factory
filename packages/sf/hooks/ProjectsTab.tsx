import type { EngineInterface } from 'claude-code';

import type { DispatcherView, ViewProject } from '../types';
import { PROJECT_ICON, age, fit, isClosed } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';

// The Projects tab: the projects table with progress and the closed-projects toggle.
export function ProjectsTab({ ui, v, cols, openItem, setView }: TabCtx) {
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
            // the done/total label is drawn inside the bar, centered; below 4 spare cells the bar becomes a plain DONE column
            let barw = Math.min(12, Math.max(0, cols - fixed - 18));
            if (barw < dw + 2) barw = 0;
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
                {projs.map((p) => {
                  const pc = p.counts;
                  const si = PROJECT_ICON[p.status] ?? {
                    icon: '▸',
                    color: 'gray',
                  };
                  // priority as an icon: critical ▲ red, high ▲ yellow, low ▽ dim, medium blank
                  const prio =
                    p.priority === 'critical'
                      ? { icon: '▲', color: 'red' }
                      : p.priority === 'high'
                        ? { icon: '▲', color: 'yellow' }
                        : p.priority === 'low'
                          ? { icon: '▽', color: 'gray' }
                          : { icon: ' ', color: 'gray' };
                  const parts = isClosed(p.status)
                    ? [`${p.status === 'done' ? 'took' : 'cancelled ·'} ${age(p.workSeconds)}`]
                    : [
                        p.planning !== '' ? `planner · ${p.planning}` : p.status === 'planning' ? 'planner queued' : '',
                        pc.doing + pc.review ? `${pc.doing + pc.review} active` : '',
                        pc.blocked ? `${pc.blocked} blocked` : '',
                      ].filter(Boolean);
                  const filled = pc.total > 0 ? Math.round((pc.done / pc.total) * barw) : 0;
                  const label = `${pc.done}/${pc.total}`;
                  const lpad = Math.floor((barw - label.length) / 2);
                  const cells = (' '.repeat(lpad) + label).padEnd(barw);
                  const row = (
                    <Text>
                      {bar} <Text color={si.color}>{si.icon}</Text> {(p.id || p.name).padEnd(idw)} {bar}{' '}
                      <Text color={prio.color}>{prio.icon}</Text> {bar}{' '}
                      {barw > 0 ? (
                        <Text>
                          <Text backgroundColor="green" color="black">
                            {cells.slice(0, filled)}
                          </Text>
                          <Text backgroundColor="gray" color="white">
                            {cells.slice(filled)}
                          </Text>
                        </Text>
                      ) : (
                        label.padStart(dw)
                      )}{' '}
                      {bar} <Text dimColor>{fit(parts.join(' · '), c4).padEnd(c4)}</Text> {bar}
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
