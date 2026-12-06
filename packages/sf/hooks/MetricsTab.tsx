import type { EngineInterface } from 'claude-code';

import type { AddFormState, DispatcherView, ViewProject } from '../types';
import { fit } from './shared.ts';
import type { TabCtx } from './shared.ts';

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
            <Text bold>Cost</Text>
            {costs.map((p) => {
              const c = p.cost as NonNullable<ViewProject['cost']>;
              const share = c.share ?? 0;
              const warn = c.maxUsd != null && share >= 0.8;
              const filled = Math.min(barw, Math.round(share * barw));
              return (
                <Text key={`cost:${p.id}`} color={warn ? 'red' : undefined}>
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
        const weeks = (v.weekly?.weeks ?? []).slice(-4).reverse();
        if (!weeks.some((w) => w.done > 0 || w.usd > 0)) return null;
        const spark = (a: number[]): string => {
          const max = Math.max(...a);
          return a.map((x) => (max > 0 ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor((x / max) * 7.999))] : '▁')).join('');
        };
        return (
          <Box flexDirection="column">
            <Text> </Text>
            <Text bold>Looking back</Text>
            {weeks.map((w) => (
              <Text key={`week:${w.week}`} dimColor>
                {fit(
                  `${w.week.slice(5)} ${w.done} done · ${w.merged} merged · $${w.usd.toFixed(2)} · ${Math.round(w.firstPassRate * 100)}% first pass`,
                  cols,
                )}
              </Text>
            ))}
            {(v.weekly?.costPerProject ?? []).map((p) => (
              <Text key={`trend:${p.project}`}>
                {fit(`${(p.project || 'ad hoc').padEnd(8)} ${spark(p.usd.slice(-12))}`, cols)}
              </Text>
            ))}
          </Box>
        );
      })()}
      {v.totals !== '' && <Text dimColor>{fit(v.totals, cols)}</Text>}
      <Text dimColor>{fit('t = turns, tokens in/out, finished runs only', cols)}</Text>
    </Box>
  );
}
