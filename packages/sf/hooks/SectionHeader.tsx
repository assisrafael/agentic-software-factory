import { SECTION_COLOR, sectionParts } from './shared.ts';
import type { TabCtx } from './shared.ts';

// The one section header of the sidebar: bold title, a thin line filling the row, the count at the right.
export function sectionHeader(
  ui: TabCtx['ui'],
  cols: number,
  title: string,
  count?: number | string,
  color: string | undefined = SECTION_COLOR,
) {
  const { Text } = ui;
  const p = sectionParts(cols, title, count);
  return (
    <Text key={`section:${title}`}>
      <Text bold color={color}>
        {p.title}
      </Text>{' '}
      <Text dimColor>{p.line}</Text>
      {p.count ? ' ' : ''}
      {p.count ? <Text bold>{p.count}</Text> : null}
    </Text>
  );
}
