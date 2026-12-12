// The overview: the headline figures of the four reports (delivery, cost, quality, review) in one report.
import { readEvents } from '../data/factory/events.ts';
import { readTasks } from '../data/factory/tasks.ts';
import { buildCostReport } from '../cost/compute.ts';
import { computeDelivery } from '../delivery/compute.ts';
import { readDeliveryInput } from '../delivery/load.ts';
import { buildReport as buildDelivery } from '../delivery/report.ts';
import { buildReport as buildQuality, gatingWorkflows, readQuality } from '../quality/report.ts';
import type { Metric, Report, Section } from '../report/types.ts';
import { unavailable } from '../report/types.ts';
import { readReview } from '../review/report.ts';

export interface Area {
  name: string;
  run: () => Report | Promise<Report>;
}

/** The four areas, each computed in-process from the factory folder (and git/gh for quality and review). */
export function defaultAreas(factory: string, windowDays: number): Area[] {
  return [
    { name: 'Delivery', run: () => buildDelivery(computeDelivery(readDeliveryInput(factory))) },
    {
      name: 'Cost',
      run: () => {
        const ev = readEvents(factory);
        const tasks = readTasks(factory).map((t) => ({ name: t.name, status: t.status, project: t.project }));
        return buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
      },
    },
    {
      name: 'Quality',
      run: async () => {
        const opts = { windowDays, now: new Date(), gatingWorkflows: gatingWorkflows(factory) };
        const r = await readQuality(opts);
        if (!r.ok) throw new Error(r.unavailable);
        return buildQuality(r.flags, opts, r.notes);
      },
    },
    { name: 'Review', run: async () => (await readReview(factory)).report },
  ];
}

/** The metrics of every section of a report, named "section: metric" so the headline stays unambiguous. */
function headline(r: Report): Metric[] {
  return r.sections.flatMap((s) => (s.metrics ?? []).map((m) => ({ ...m, name: `${s.title}: ${m.name}` })));
}

/** One section per area. An area that throws becomes an unavailable metric with the error; the others are unaffected. */
export async function buildOverview(areas: Area[]): Promise<Report> {
  const sections: Section[] = [];
  for (const a of areas) {
    try {
      const r = await a.run();
      sections.push({ title: a.name, metrics: headline(r), notes: r.notes ?? [] });
    } catch (e) {
      sections.push({
        title: a.name,
        metrics: [unavailable('Report', `${a.name.toLowerCase()} report failed: ${(e as Error).message}`)],
      });
    }
  }
  return {
    title: 'Factory overview',
    notes: ['Headline figures of the delivery, cost, quality and review reports; run each report for its tables.'],
    sections,
  };
}
