import type { EngineInterface } from 'claude-code';

import type { DispatcherView, ViewProject } from '../types';
import { colorOf, fit } from './shared.ts';
import type { TabCtx } from './shared.ts';
import { sectionHeader } from './SectionHeader.tsx';

// The Metrics tab: cost per project, Looking back (weeks and per-project trend), the run totals.
export function MetricsTab({ ui, v, cols }: TabCtx) {
  const { Box, Text } = ui;
  return (
    <Box flexDirection="column">
      {(() => {
        const costs = v.projects.filter((p) => p.cost && (p.cost.usd > 0 || p.cost.maxUsd != null));
        if (costs.length === 0) return null;
        const days = new Map<string, number>();
        for (const p of costs) for (const d of p.cost?.perDay ?? []) days.set(d.day, (days.get(d.day) ?? 0) + d.usd);
        const recent = [...days].sort(([a], [b]) => a.localeCompare(b)).slice(-5);
        const barw = Math.max(4, Math.min(12, cols - 24));
        return (
          <Box flexDirection="column">
            <Text> </Text>
            {sectionHeader(ui, cols, 'Cost', costs.length)}
            {costs.map((p) => {
              const c = p.cost as NonNullable<ViewProject['cost']>;
              const share = c.share ?? 0;
              const warn = c.maxUsd != null && share >= 0.8;
              const filled = Math.min(barw, Math.round(share * barw));
              return (
                <Text key={`cost:${p.id}`} color={warn ? colorOf('blocked') : undefined}>
                  {fit(`${(p.id || p.name).padEnd(8)} $${c.usd.toFixed(2)}`, cols - barw - 12)}
                  {c.maxUsd != null
                    ? ` ${'█'.repeat(filled)}${'░'.repeat(barw - filled)} ${Math.round(share * 100)}% of $${c.maxUsd}${warn ? ' ⚠' : ''}`
                    : ''}
                </Text>
              );
            })}
            {recent.length > 0 && (
              <Text dimColor>{fit(recent.map(([d, u]) => `${d.slice(5)} $${u.toFixed(2)}`).join(' · '), cols)}</Text>
            )}
          </Box>
        );
      })()}
      {(() => {
        const wk = v.weekly;
        if (!wk) return null;
        const weeks = wk.weeks.slice(-4);
        const byDay = weeks.length < 3;
        const rows: {
          key: string;
          label: string;
          done: number;
          merged?: number;
          usd: number;
          rate?: number;
        }[] = byDay
          ? (wk.days ?? []).map((d) => ({
              key: d.day,
              label: d.day.slice(5),
              done: d.done,
              usd: d.usd,
            }))
          : weeks
              .map((w) => ({
                key: w.week,
                label: `Week of ${w.week.slice(5)}`,
                done: w.done,
                merged: w.merged,
                usd: w.usd,
                rate: w.firstPassRate,
              }))
              .reverse();
        if (!rows.some((r) => r.done > 0 || r.usd > 0)) return null;
        const n = byDay ? rows.length : weeks.length;
        // one maximum across projects so the bars compare; $0 projects are left out
        const series = ((byDay ? wk.costPerProjectDay : wk.costPerProject) ?? [])
          .map((p) => ({ project: p.project, usd: p.usd.slice(-n) }))
          .map((p) => ({ ...p, total: p.usd.reduce((a, b) => a + b, 0) }))
          .filter((p) => p.total > 0);
        const max = Math.max(0, ...series.flatMap((p) => p.usd));
        const spark = (a: number[]): string =>
          a
            .map((x) =>
              max > 0 ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.max(x > 0 ? 1 : 0, Math.floor((x / max) * 7.999)))] : '▁',
            )
            .join('');
        return (
          <Box flexDirection="column">
            <Text> </Text>
            {sectionHeader(ui, cols, 'Looking back', rows.length)}
            {rows.map((r) => (
              <Box key={`week:${r.key}`} flexDirection="column">
                <Text dimColor>
                  {fit(
                    `${r.label} ${r.done} done${r.merged != null ? ` · ${r.merged} merged` : ''} · $${r.usd.toFixed(2)}`,
                    cols,
                  )}
                </Text>
                {r.rate != null && r.done > 0 && (
                  <Text dimColor>{fit(`  first-pass ${Math.round(r.rate * 100)}%`, cols)}</Text>
                )}
              </Box>
            ))}
            {series.map((p) => (
              <Text key={`trend:${p.project}`}>
                {fit(`${(p.project || 'ad hoc').padEnd(8)} $${p.total.toFixed(2)} ${spark(p.usd)}`, cols)}
              </Text>
            ))}
            {series.length > 0 && <Text dimColor>{fit(`bars: dollars per ${byDay ? 'day' : 'week'}`, cols)}</Text>}
          </Box>
        );
      })()}
      {v.totals !== '' && <Text dimColor>{fit(v.totals, cols)}</Text>}
      <Text dimColor>{fit('t = turns, tokens in/out, finished runs only', cols)}</Text>
    </Box>
  );
}
