import { PROJECT_ICON, fit, look } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { ProjectDetail } from './ProjectDetail.tsx';
import { sectionHeader } from './SectionHeader.tsx';

// The Projects tab: every project (closed ones too) in a bordered table, as the Overview's; the one picked shows its detail
// below, none picked asks to pick one.
export function ProjectsTab(ctx: TabCtx) {
  const { ui, v, cols, setView } = ctx;
  const { Box, Text, Button } = ui;
  const projs = v.projects.filter((p) => p.id !== '');
  const selected = projs.find((p) => p.id === v.selectedProject);
  const idw = Math.max(2, ...projs.map((p) => p.id.length));
  const stw = Math.max(6, ...projs.map((p) => p.status.length));
  const prog = (p: (typeof projs)[number]) => `${p.counts.done}/${p.counts.total}`;
  const pw = Math.max(8, ...projs.map((p) => prog(p).length));
  // five vertical bars, the cells' padding (8) and the status icon with its space in the Id cell
  const namew = Math.max(4, cols - 5 - 8 - 2 - idw - stw - pw);
  const line = (l: string, m: string, r: string) => (
    <Text dimColor>
      {l}
      {'─'.repeat(idw + 4)}
      {m}
      {'─'.repeat(namew + 2)}
      {m}
      {'─'.repeat(stw + 2)}
      {m}
      {'─'.repeat(pw + 2)}
      {r}
    </Text>
  );
  const bar = <Text dimColor>│</Text>;
  return (
    <Box flexDirection="column">
      {sectionHeader(ui, cols, 'Projects', projs.length)}
      {projs.length > 0 && (
        <Box flexDirection="column">
          {line('┌', '┬', '┐')}
          <Text
            dimColor
          >{`│ ${'ID'.padEnd(idw + 2)} │ ${'NAME'.padEnd(namew)} │ ${'STATUS'.padEnd(stw)} │ ${'PROGRESS'.padEnd(pw)} │`}</Text>
          {line('├', '┼', '┤')}
          {projs.map((p) => {
            const si = PROJECT_ICON[p.status] ?? { icon: '▸', status: 'todo' };
            const on = p.id === v.selectedProject;
            return (
              <Button key={`pick:${p.id}`} plain onPress={() => setView((s) => ({ ...s, selectedProject: p.id }))}>
                <Text bold={on}>
                  {bar} <Text {...look(si.status)}>{si.icon}</Text> {p.id.padEnd(idw)} {bar}{' '}
                  {fit(p.name, namew).padEnd(namew)} {bar} {p.status.padEnd(stw)} {bar} {prog(p).padEnd(pw)} {bar}
                </Text>
              </Button>
            );
          })}
          {line('└', '┴', '┘')}
        </Box>
      )}
      {selected ? (
        <ProjectDetail {...ctx} project={selected} />
      ) : (
        <Text dimColor>Pick a project to see its goal and tasks.</Text>
      )}
    </Box>
  );
}
