import { WEEKDAYS, type Session, type WeekSessions } from '@/types/branch';

/*
 * A week of hours set once for every day (Settings › Opening hours › Same hours every day). What's
 * saved stays each day's own sessions; a day without any is closed.
 */

const isOpen = (sessions: readonly Session[]) => sessions.length > 0;

const wordsOf = (sessions: readonly Session[]) =>
  JSON.stringify(sessions.map((s) => [s.label?.trim() ?? '', s.opens, s.closes]));

/** Whether its open days all have the same sessions, so that one set of times says it all. */
export const sameEveryDay = (week: WeekSessions): boolean =>
  new Set(
    WEEKDAYS.map((d) => week[d])
      .filter(isOpen)
      .map(wordsOf),
  ).size <= 1;

/** The week with these sessions on every open day; closed days stay closed. */
export const onOpenDays = (week: WeekSessions, sessions: Session[]): WeekSessions =>
  Object.fromEntries(
    WEEKDAYS.map((d) => [d, isOpen(week[d]) ? sessions : []]),
  ) as unknown as WeekSessions;
