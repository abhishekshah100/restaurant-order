import { describe, expect, it } from 'vitest';
import type { KitchenFigures, KitchenReport } from '@/api/contracts';
import { kitchenTimesPath } from '@/lib/adminNav';
import { offFeature } from '@/lib/adminPlan';
import {
  busiestHours,
  kitchenBuckets,
  kitchenFigure,
  kitchenHours,
  latePercent,
} from '@/lib/kitchenReport';
import { shiftDay } from '@/lib/dayRange';

/* Reports › Kitchen times: the days folded for the chart, the hours, the headline figures. */

const day = (
  key: string,
  tickets: number,
  averageReady: number | null,
  late = 0,
): KitchenReport['days'][number] => ({
  day: key,
  tickets,
  timed: averageReady === null ? 0 : tickets,
  averageReady,
  late,
});
const hour = (h: number, tickets: number): KitchenReport['hours'][number] => ({
  hour: h,
  tickets,
  timed: tickets,
  averageReady: 10,
  late: 0,
});

describe('kitchen times by day', () => {
  it('keeps each day of a short span, a quiet one too', () => {
    const { grain, buckets } = kitchenBuckets([
      day('2026-12-01', 4, 12.5, 1),
      day('2026-12-02', 0, null),
    ]);
    expect(grain).toBe('day');
    expect(buckets).toEqual([
      { from: '2026-12-01', to: '2026-12-01', tickets: 4, timed: 4, averageReady: 12.5, late: 1 },
      { from: '2026-12-02', to: '2026-12-02', tickets: 0, timed: 0, averageReady: null, late: 0 },
    ]);
  });

  it('folds a long span into weeks, a busy day weighing more than a quiet one', () => {
    const days = Array.from({ length: 60 }, (_, i) => day(shiftDay('2026-10-01', i), 0, null));
    days[0] = day('2026-10-01', 1, 40, 1);
    days[1] = day('2026-10-02', 9, 10, 2);
    const { grain, buckets } = kitchenBuckets(days);
    expect(grain).toBe('week');
    expect(buckets).toHaveLength(9);
    expect(buckets[0]).toEqual({
      from: '2026-10-01',
      to: '2026-10-07',
      tickets: 10,
      timed: 10,
      averageReady: 13,
      late: 3,
    });
    expect(buckets[8]).toMatchObject({ from: '2026-11-26', to: '2026-11-29', averageReady: null });
  });

  it('folds a year by the Nepali month where the branch uses it', () => {
    const days = Array.from({ length: 200 }, (_, i) => day(shiftDay('2026-06-01', i), 1, 10));
    const { grain, buckets } = kitchenBuckets(days, 'bs');
    expect(grain).toBe('month');
    // 2083 Asar starts on 15 June 2026.
    expect(buckets[1]?.from).toBe('2026-06-15');
  });
});

describe('the hours', () => {
  it('draws from the first hour with tickets to the last, and names the busiest', () => {
    const hours = Array.from({ length: 24 }, (_, h) =>
      hour(h, h === 12 ? 3 : h === 19 ? 8 : h === 20 ? 8 : 0),
    );
    expect(kitchenHours(hours).map((h) => h.hour)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(busiestHours(hours)).toEqual([19, 20]);
    expect(kitchenHours(hours.map((h) => ({ ...h, tickets: 0 })))).toEqual([]);
    expect(busiestHours([])).toEqual([]);
  });
});

describe('the headline', () => {
  const figures: KitchenFigures = {
    tickets: 12,
    timed: 8,
    averageReady: 16.4,
    late: 3,
    items: 30,
    averageStart: 4,
    averageCook: null,
    nineInTen: 22,
    averageLate: 5,
    open: 1,
    unmarked: 3,
    cancelled: 0,
  };

  it('shows late tickets as a share of those with a time', () => {
    expect(kitchenFigure(figures, 'late')).toBe(38);
    expect(latePercent({ late: 0, timed: 0 })).toBeNull();
    expect(kitchenFigure(figures, 'ready')).toBe(16.4);
    expect(kitchenFigure(figures, 'cook')).toBeNull();
    expect(kitchenFigure(figures, 'tickets')).toBe(12);
  });
});

describe('the page', () => {
  it('keeps the days and the station in its address', () => {
    expect(kitchenTimesPath()).toBe('/admin/dashboard/kitchen-times/');
    expect(kitchenTimesPath({ from: '2026-12-01', to: '2026-12-07' }, 'bar')).toBe(
      '/admin/dashboard/kitchen-times/?from=2026-12-01&to=2026-12-07&station=bar',
    );
  });

  it('is hidden where the package leaves kitchen activity out', () => {
    expect(offFeature({ features: ['ordering', 'reports'] }, 'kitchenTimes')).toBe(
      'kitchenActivity',
    );
    expect(
      offFeature({ features: ['ordering', 'reports', 'kitchenActivity'] }, 'kitchenTimes'),
    ).toBeUndefined();
  });
});
