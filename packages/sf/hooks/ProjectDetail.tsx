import type { ViewProject, ViewRow } from '../types';
import { CONFIRM_MS, ICON, fit, look, timeRange, tokenCount, usdRange } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';

// The groups of a project's tasks, in display order.
export const TASK_GROUPS = ['blocked', 'doing', 'review', 'todo', 'done'] as const;

// The actions that apply to a status, in display order (mirrors projectActionsOf of the engine, plus cancel).
const ACTIONS: Record<string, string[]> = {
  draft: ['approve', 'cancel'],
  planning: [],
  active: ['pause', 'close', 'cancel'],
  paused: ['resume', 'close', 'cancel'],
};
const LABEL: Record<string, string> = {
  approve: 'Approve',
  resume: 'Resume',
  pause: 'Pause',
  close: 'Done',
  cancel: 'Cancel',
};
// Done and cancel need a second press.
const CONFIRMED = ['close', 'cancel'];

// The estimate lines of the detail; none for a paused or finished project or when it could not be computed.
const estimateLines = (status: string, e: ViewProject['estimate']) => {
  if (status !== 'active' || !e) return [];
  if (e.noData) return ['no data yet'];
  const out: string[] = [];
  if (e.timeSeconds) out.push(`time ${timeRange(e.timeSeconds)}`);
  if (e.usd) out.push(`cost ${usdRange(e.usd)}${e.stoppedByBudget ? ' (stops at budget)' : ''}`);
  else if (e.stoppedByBudget) out.push('stops at budget');
  out.push(`waits ${e.waits}${e.needsPeople ? ' (people must act first)' : ''}`);
  return out;
};

// The detail of one project: its goal and milestones as plain text, then its tasks grouped by status.
export function ProjectDetail({
  ui,
  v,
  cols,
  openItem,
  setView,
  after,
  projectAction,
  project,
}: TabCtx & { project: ViewProject }) {
  const { Box, Text, Button } = ui;
  const tasks = v.rows.filter((r: ViewRow) => r.project === project.id);
  const goal = project.goal?.trim() ?? '';
  const cost = project.cost;
  const milestones = project.milestones?.trim() ?? '';
  const actions = ACTIONS[project.status] ?? [];
  const pending = v.projectConfirm;
  const press = (a: string) => {
    const key = `${project.id}:${a}`;
    if (!CONFIRMED.includes(a) || pending === key) return projectAction(a, project.id);
    setView((s) => ({ ...s, projectConfirm: key, projectNotice: '' }));
    after(CONFIRM_MS, () => setView((s) => (s.projectConfirm === key ? { ...s, projectConfirm: '' } : s)));
  };
  return (
    <Box flexDirection="column">
      {sectionHeader(ui, cols, project.name || project.id)}
      {actions.length > 0 && (
        <Box flexDirection="row">
          {actions.map((a) => (
            <Button
              key={`pact:${a}`}
              label={pending === `${project.id}:${a}` ? `${LABEL[a]}? Press to confirm` : LABEL[a]}
              onPress={() => press(a)}
            />
          ))}
        </Box>
      )}
      {v.projectNotice !== '' && <Text color="yellow">{fit(v.projectNotice, cols)}</Text>}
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
      {sectionHeader(ui, cols, 'Cost')}
      <Text>
        {fit(`spent $${(cost?.usd ?? 0).toFixed(2)} of ${cost?.maxUsd != null ? `$${cost.maxUsd}` : 'no limit'}`, cols)}
      </Text>
      <Text>
        {fit(
          `tokens ${tokenCount(cost?.tokens ?? 0)} of ${cost?.maxTokens != null ? tokenCount(cost.maxTokens) : 'no limit'}`,
          cols,
        )}
      </Text>
      {estimateLines(project.status, project.estimate).map((l) => (
        <Text key={`est:${l}`} dimColor={l === 'no data yet'}>
          {fit(l, cols)}
        </Text>
      ))}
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
                {status === 'blocked' && <Text dimColor>{fit(`  ${t.blockedReason || 'no reason given'}`, cols)}</Text>}
              </Box>
            ))}
          </Box>
        );
      })}
    </Box>
  );
}
