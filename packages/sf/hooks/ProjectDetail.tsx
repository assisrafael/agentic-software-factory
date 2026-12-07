import type { ViewProject, ViewRow } from '../types';
import { ICON, fit, look } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';

// The groups of a project's tasks, in display order.
export const TASK_GROUPS = ['blocked', 'doing', 'review', 'todo', 'done'] as const;

// The detail of one project: its goal and milestones as plain text, then its tasks grouped by status.
export function ProjectDetail({ ui, v, cols, openItem, project }: TabCtx & { project: ViewProject }) {
  const { Box, Text, Button } = ui;
  const tasks = v.rows.filter((r: ViewRow) => r.project === project.id);
  const goal = project.goal?.trim() ?? '';
  const milestones = project.milestones?.trim() ?? '';
  return (
    <Box flexDirection="column">
      {sectionHeader(ui, cols, project.name || project.id)}
      {goal === '' && milestones === '' ? (
        <Text dimColor>no plan</Text>
      ) : (
        <Box flexDirection="column">
          {goal !== '' && (
            <Box flexDirection="column">
              <Text bold>Goal</Text>
              <Text>{goal}</Text>
            </Box>
          )}
          {milestones !== '' && (
            <Box flexDirection="column">
              <Text bold>Milestones</Text>
              <Text>{milestones}</Text>
            </Box>
          )}
        </Box>
      )}
      {TASK_GROUPS.map((status) => {
        const group = tasks.filter((t) => t.status === status);
        if (group.length === 0) return null;
        return (
          <Box key={`group:${status}`} flexDirection="column">
            {sectionHeader(ui, cols, status, group.length)}
            {group.map((t) => (
              <Box key={`task:${t.name}`} flexDirection="column">
                <Button key={`open:${t.name}`} plain onPress={() => openItem('task', t.name)}>
                  <Text {...look(status)}>
                    {ICON[status] ?? '○'} {fit(t.name, cols - 3)}
                  </Text>
                </Button>
                {status === 'blocked' && (
                  <Text dimColor>{fit(`  ${t.blockedReason || 'no reason given'}`, cols)}</Text>
                )}
              </Box>
            ))}
          </Box>
        );
      })}
    </Box>
  );
}
