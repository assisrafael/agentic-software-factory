import type { TabCtx } from './shared.ts';
import { ProjectsTable } from './ProjectsTable.tsx';

// The Projects tab: the shared projects table (until the explorer replaces it).
export function ProjectsTab(ctx: TabCtx) {
  return <ProjectsTable {...ctx} />;
}
