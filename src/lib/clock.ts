import { atNoon } from '@/lib/dayRange';
import { inNepaliTable, nepaliDayParts, nepaliDayText } from '@/lib/nepaliCalendar';
import type { Branch } from '@/types/branch';

/** What time formatting needs from a branch: its calendar too, where it shows the Nepali one. */
export type ClockRegion = Pick<Branch, 'locale' | 'timezone'> & Partial<Pick<Branch, 'calendar'>>;

/** Times and days in one branch's time zone. Build one with createClock (or useRegion().clock). */
export interface Clock {
  /** The calendar its dates are written in: `bs` (Nepali) where the branch shows it. */
  calendar: 'ad' | 'bs';
  /** "7:42 PM" in the branch's local time. */
  time(at: Date | string): string;
  /**
   * "12 Sep 2026" in the branch's local time; "27 Bhadra 2083" in a branch showing the Nepali
   * calendar (Settings › Branch details).
   */
  date(at: Date | string): string;
  /** A calendar day ("2026-09-12") as "12 Sep 2026": the same day wherever the branch is. */
  day(dayKey: string): string;
  /** A calendar day without its year, for charts and lists: "12 Sep", "27 Bhadra". */
  dayMonth(dayKey: string): string;
  /** "12 Sep 2026, 7:42 PM": when something happened or is booked, so it never reads ambiguous. */
  dateTime(at: Date | string): string;
  /** The branch's calendar day: "2026-10-03". */
  dayKey(at: Date | string): string;
  /** Both on the same calendar day at the branch ("today" is the branch's today). */
  isSameDay(a: Date | string, b: Date | string): boolean;
  /** ISO timestamp of local "HH:MM" on the branch's day `daysAgo` before `now`: "2026-10-03T19:42:00+05:30". */
  localTimestamp(daysAgo: number, time: string, now: Date): string;
}

const DAY_MS = 86_400_000;

/**
 * A day's parts for a day chip: "Sat", "17", "Oct" (English, as dates are written elsewhere);
 * with `bs`, the Nepali day and month: "Sat", "1", "Shrawan".
 */
export function dayParts(key: string, calendar: 'ad' | 'bs' = 'ad') {
  const at = atNoon(key);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(at);
  const weekday = part({ weekday: 'short' });
  if (calendar === 'bs' && inNepaliTable(key)) {
    const { day, month } = nepaliDayParts(key);
    return { weekday, day, month };
  }
  return { weekday, day: part({ day: 'numeric' }), month: part({ month: 'short' }) };
}

const toDate = (at: Date | string) => (typeof at === 'string' ? new Date(at) : at);

const partsOf = (format: Intl.DateTimeFormat, at: Date | string) =>
  Object.fromEntries(format.formatToParts(toDate(at)).map((p) => [p.type, p.value]));

const cache = new WeakMap<ClockRegion, Clock>();

/**
 * A calendar day in an Excel file: as it is ("2026-11-18", so a spreadsheet sorts it) on the
 * English calendar; as the screens write it ("2 Mangsir 2083") where the branch shows Nepali.
 */
export const fileDay = (clock: Clock, key: string): string =>
  clock.calendar === 'bs' ? clock.day(key) : key;

/** The clock for a branch. Built once per branch object. */
export function createClock(region: ClockRegion): Clock {
  const cached = cache.get(region);
  if (cached) return cached;
  const timeZone = region.timezone;
  const timeParts = new Intl.DateTimeFormat(region.locale, {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
    timeZone,
  });
  // The short English month as drawn ("12 Sep 2026"); en-IN and en-GB would say "Sept".
  const dateParts = new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone });
  const offset = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });

  const dayKey = (at: Date | string) => day.format(toDate(at));
  /** "+05:45" (Intl says "GMT+05:45", or just "GMT" for UTC). */
  const utcOffset = (at: Date) => partsOf(offset, at).timeZoneName?.replace('GMT', '') || '+00:00';

  const calendar = region.calendar === 'bs' ? 'bs' : 'ad';

  const clock: Clock = {
    calendar,
    time(at) {
      // One style everywhere, as drawn: "7:42 PM" (en-IN alone would write "7:42 pm").
      const p = partsOf(timeParts, at);
      return `${p.hour}:${p.minute} ${p.dayPeriod?.toUpperCase()}`;
    },
    date(at) {
      const nepali = calendar === 'bs' ? nepaliDayText(dayKey(at)) : null;
      if (nepali) return nepali;
      const p = partsOf(dateParts, at);
      return `${p.day} ${p.month} ${p.year}`;
    },
    // Midday UTC is the same calendar day in every time zone a branch can be in.
    day: (key) => clock.date(`${key}T12:00:00Z`),
    dayMonth(key) {
      const p = dayParts(key, calendar);
      return `${p.day} ${p.month}`;
    },
    dateTime(at) {
      return `${clock.date(at)}, ${clock.time(at)}`;
    },
    dayKey,
    isSameDay: (a, b) => dayKey(a) === dayKey(b),
    localTimestamp(daysAgo, time, now) {
      const day = dayKey(new Date(now.getTime() - daysAgo * DAY_MS));
      return `${day}T${time}:00${utcOffset(now)}`;
    },
  };
  cache.set(region, clock);
  return clock;
}
