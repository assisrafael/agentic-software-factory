import { PROJECT_ICON, fit, isClosed, look } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { ProjectDetail } from './ProjectDetail.tsx';
import { sectionHeader } from './SectionHeader.tsx';

// The Projects tab: a list of the projects; the one picked shows its detail below, none picked asks to pick one.
export function ProjectsTab(ctx: TabCtx) {
  const { ui, v, cols, setView } = ctx;
  const { Box, Text, Button } = ui;
  const projs = v.projects.filter((p) => p.id !== '' && (!isClosed(p.status) || v.showClosed));
  const selected = v.projects.find((p) => p.id !== '' && p.id === v.selectedProject);
  return (
    <Box flexDirection="column">
      {sectionHeader(ui, cols, 'Projects', projs.length)}
      {projs.map((p) => {
        const si = PROJECT_ICON[p.status] ?? { icon: '▸', status: 'todo' };
        const on = p.id === v.selectedProject;
        return (
          <Button key={`pick:${p.id}`} plain onPress={() => setView((s) => ({ ...s, selectedProject: p.id }))}>
            <Text bold={on}>
              {on ? '>' : ' '} <Text {...look(si.status)}>{si.icon}</Text>{' '}
              {fit(`${p.id} ${p.name}`, cols - 4)}
            </Text>
          </Button>
        );
      })}
      {v.projects.some((p) => isClosed(p.status)) && (
        <Button
          key="closed"
          label={v.showClosed ? 'Hide closed projects' : 'Show closed projects'}
          onPress={() => setView((s) => ({ ...s, showClosed: !s.showClosed }))}
        />
      )}
      {selected ? (
        <ProjectDetail {...ctx} project={selected} />
      ) : (
        <Text dimColor>Pick a project to see its goal and tasks.</Text>
      )}
    </Box>
  );
}
