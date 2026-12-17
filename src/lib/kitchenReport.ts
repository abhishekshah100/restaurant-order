import type { KitchenFigures, KitchenReport, KitchenTimes } from '@/api/contracts';
import { grainOf, trendBuckets, type TrendGrain } from './salesReport';

/*
 * Reports › Kitchen times, pure: the days as the chart's columns (days, weeks or months, as
 * Sales), the hours worth drawing, and the headline figures against the span before.
 */

/** One column of the chart by day: a day, a week or a month of tickets. */
export interface KitchenBucket extends KitchenTimes {
  from: string;
  to: string;
}

/** Some days as one: their tickets summed, their average by how many tickets each had. */
function together(days: readonly KitchenTimes[]): KitchenTimes {
  const sum = (pick: (d: KitchenTimes) => number) => days.reduce((n, d) => n + pick(d), 0);
  const averaged = days.filter((d) => d.averageReady !== null);
  const weight = averaged.reduce((n, d) => n + d.timed, 0);
  const minutes = averaged.reduce((n, d) => n + (d.averageReady ?? 0) * d.timed, 0);
  return {
    tickets: sum((d) => d.tickets),
    timed: sum((d) => d.timed),
    averageReady: weight > 0 ? Math.round((minutes / weight) * 10) / 10 : null,
    late: sum((d) => d.late),
  };
}

/** The span's days as the chart's columns, folded as the Sales report folds them. */
export function kitchenBuckets(
  days: KitchenReport['days'],
  calendar: 'ad' | 'bs' = 'ad',
): { grain: TrendGrain; buckets: KitchenBucket[] } {
  const grain = grainOf(days.length);
  const spans = trendBuckets(
    days.map((d) => ({ day: d.day, netSales: 0, orders: d.tickets })),
    grain,
    calendar,
  );
  return {
    grain,
    buckets: spans.map(({ from, to }) => ({
      from,
      to,
      ...together(days.filter((d) => d.day >= from && d.day <= to)),
    })),
  };
}

/** The hours worth drawing: from the first with tickets to the last. */
export function kitchenHours(hours: KitchenReport['hours']): KitchenReport['hours'] {
  const busy = hours.filter((h) => h.tickets > 0);
  const [first, last] = [busy[0], busy.at(-1)];
  return first && last ? hours.filter((h) => h.hour >= first.hour && h.hour <= last.hour) : [];
}

/** The busiest hours by tickets, most first (at most `count`, only those that had any). */
export const busiestHours = (hours: KitchenReport['hours'], count = 2): number[] =>
  [...hours]
    .filter((h) => h.tickets > 0)
    .sort((a, b) => b.tickets - a.tickets || a.hour - b.hour)
    .slice(0, count)
    .map((h) => h.hour);

/** The share of timed tickets that were late (0–100); null when none was timed. */
export const latePercent = ({ late, timed }: Pick<KitchenTimes, 'late' | 'timed'>) =>
  timed > 0 ? Math.round((late / timed) * 100) : null;

export type KitchenFigure = 'ready' | 'start' | 'cook' | 'late' | 'tickets';

/** The headline numbers, in the order a manager reads them. */
export const KITCHEN_FIGURES: readonly KitchenFigure[] = [
  'ready',
  'start',
  'cook',
  'late',
  'tickets',
];

/** A headline number: minutes, the percent that were late, or how many tickets; null: none. */
export function kitchenFigure(figures: KitchenFigures, key: KitchenFigure): number | null {
  switch (key) {
    case 'ready':
      return figures.averageReady;
    case 'start':
      return figures.averageStart;
    case 'cook':
      return figures.averageCook;
    case 'late':
      return latePercent(figures);
    case 'tickets':
      return figures.tickets;
  }
}
