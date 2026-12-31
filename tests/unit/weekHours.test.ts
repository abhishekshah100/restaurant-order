import { describe, expect, it } from 'vitest';
import { hoursErrors, onOpenDays, sameEveryDay, weekErrors } from '@/lib/branchSettings';
import { WEEKDAYS, type Session, type Weekday, type WeekSessions } from '@/types/branch';

/*
 * Settings › Opening hours › Same hours every day: one set of times over the week's own sessions.
 */

const DAY: Session[] = [{ opens: '10:00', closes: '22:00' }];
const LUNCH_AND_DINNER: Session[] = [
  { label: 'Lunch', opens: '11:00', closes: '15:00' },
  { label: 'Dinner', opens: '18:00', closes: '23:00' },
];
const week = (
  sessions: Session[],
  but: Partial<Record<Weekday, Session[]>> = {},
): WeekSessions => ({
  ...(Object.fromEntries(WEEKDAYS.map((d) => [d, sessions])) as WeekSessions),
  ...but,
});

describe('a week with the same hours every day', () => {
  it('is one whose open days have the same sessions', () => {
    expect(sameEveryDay(week(DAY))).toBe(true);
    expect(sameEveryDay(week(LUNCH_AND_DINNER))).toBe(true);
    // A closed day doesn't change that, nor a week closed altogether.
    expect(sameEveryDay(week(DAY, { sat: [] }))).toBe(true);
    expect(sameEveryDay(week([]))).toBe(true);
  });

  it('isn’t when one day opens, closes or is named otherwise', () => {
    expect(sameEveryDay(week(DAY, { fri: [{ opens: '10:00', closes: '23:00' }] }))).toBe(false);
    expect(sameEveryDay(week(DAY, { fri: LUNCH_AND_DINNER }))).toBe(false);
    expect(sameEveryDay(week(DAY, { fri: [{ ...DAY[0]!, label: 'Dinner' }] }))).toBe(false);
    // An empty name is none.
    expect(sameEveryDay(week(DAY, { fri: [{ ...DAY[0]!, label: ' ' }] }))).toBe(true);
  });

  it('gets its hours on the open days only', () => {
    expect(onOpenDays(week(DAY, { sat: [] }), LUNCH_AND_DINNER)).toEqual(
      week(LUNCH_AND_DINNER, { sat: [] }),
    );
  });
});

describe('a week’s mistakes', () => {
  it('are found for takeaway’s own hours as for the opening hours', () => {
    const overlapping = week([DAY[0]!, { opens: '19:00', closes: '23:00' }]);
    expect(weekErrors(week(DAY), 30)).toEqual([]);
    expect(weekErrors(overlapping, 30)).toEqual(['sessionOverlap']);
    expect(weekErrors(week([{ opens: '10:00', closes: '11:00' }]), 60)).toEqual(['lastOrders']);
    expect(
      hoursErrors({
        days: week(DAY),
        lastOrdersMinutes: 30,
        takeaway: overlapping,
        delivery: null,
        specialDays: [],
      }),
    ).toEqual(['sessionOverlap']);
  });
});
