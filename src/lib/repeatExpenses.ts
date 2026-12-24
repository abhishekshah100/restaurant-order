import type { Expense } from '@/api/contracts';
import {
  PAYMENT_HISTORY_LIMITS,
  dayCount,
  firstDay,
  shiftDay,
  withPlanHistory,
  type DayRange,
} from './dayRange';
import { expenseDraft, expenseProblems, firstExpenseDay, type ExpenseDraft } from './expenses';
import { parseCost, quantityText } from './inventory';
import { sumMoney } from './money';
import { inNepaliTable, nepaliDayParts } from './nepaliCalendar';
import { monthSteps } from './profitLoss';
import { monthStart } from './salesReport';

/*
 * Last month's costs again (Admin › Expenses): which of the month before's expenses the month
 * shown doesn't have yet, and each as typed again. Nothing is recorded by itself: staff tick what
 * was paid.
 */

type Calendar = 'ad' | 'bs';

/** A month by its name alone, for a sentence: "November", "Kartik". */
export const monthWord = (day: string, calendar: Calendar): string =>
  calendar === 'bs' && inNepaliTable(day)
    ? nepaliDayParts(day).month
    : new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(
        new Date(`${day}T12:00:00Z`),
      );

/**
 * The month whose costs the days shown can have again: the one before, where the days are one
 * month (this one up to today, or a past one whole). None when part of it is before the package's
 * History days (`planDays`), or the month shown is too long ago to record an expense in.
 */
export function monthToRepeat(
  days: DayRange,
  { today, calendar, planDays }: { today: string; calendar: Calendar; planDays: number | null },
): DayRange | undefined {
  const first = firstDay(today, withPlanHistory(PAYMENT_HISTORY_LIMITS, planDays));
  const { before } = monthSteps(days, { today, first, calendar });
  return days.from >= firstExpenseDay(today, planDays) ? before : undefined;
}

/* ---------- What to offer ---------- */

export interface RepeatOffer {
  /** The month before's expense. */
  was: Expense;
  /** Paid again and again then (gas, milk): not a cost that comes once a month. */
  often: boolean;
  /** One the month shown has that may be this one, under another name (the closest in amount). */
  maybe?: Expense;
}

/** Paid on more days than this in a month: bought as needed, not monthly. */
const OFTEN_DAYS = 2;

/** "World Link", "worldlink" and "World-Link" are the same. */
const nameOf = ({ paidTo = '' }: Expense) =>
  paidTo.toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Takes the closest in amount to `e` out of `left`, of those that fit: it, if there was one. */
function take(left: Expense[], e: Expense, fits: (was: Expense) => boolean = () => true) {
  const gap = (was: Expense) => Math.abs(was.amount - e.amount);
  const best = left.filter(fits).sort((a, b) => gap(a) - gap(b))[0] as Expense | undefined;
  if (best) left.splice(left.indexOf(best), 1);
  return best;
}

/**
 * The month before's expenses that the month shown (`now`) doesn't have yet, by category and who
 * was paid; one that doesn't say who stands for any of its category, and so does any for a
 * category paid once (the rent, whoever it says took it). Cancelled ones and `hidden` categories
 * are left out. The categories that cost most first.
 */
export function repeatOffers(
  before: readonly Expense[],
  now: readonly Expense[],
  hidden: ReadonlySet<string> = new Set(),
): RepeatOffer[] {
  const paid = before.filter((e) => !e.cancelled && !hidden.has(e.category.id));
  const offers = [...new Set(paid.map((e) => e.category.id))].map((id) => {
    const then = paid.filter((e) => e.category.id === id);
    const here = now.filter((e) => !e.cancelled && e.category.id === id);
    if (then.length === 1 && here.length > 0) return [];
    const left = [...then];
    const others = here
      .filter((e) => !take(left, e, (was) => nameOf(was) === nameOf(e)))
      .filter((e) => !take(left, e, (was) => !nameOf(was) || !nameOf(e)));
    const spare = [...left];
    const maybe = new Map(others.map((e) => [take(spare, e), e]));
    return left
      .sort((a, b) => b.amount - a.amount)
      .map((was): RepeatOffer => {
        const days = new Set(then.filter((e) => nameOf(e) === nameOf(was)).map((e) => e.day));
        return { was, often: days.size > OFTEN_DAYS, maybe: maybe.get(was) };
      });
  });
  const cost = (of: RepeatOffer[]) => sumMoney(of.map((o) => o.was.amount));
  return offers.sort((a, b) => cost(b) - cost(a)).flat();
}

/* ---------- One typed again ---------- */

/** The same day of the month shown; its last day where there's none (the 31st, days not here yet). */
function sameDay(day: string, { from, to }: DayRange, calendar: Calendar): string {
  const nth = dayCount({ from: monthStart(day, calendar), to: day });
  const same = shiftDay(from, nth - 1);
  return same < to ? same : to;
}

/**
 * One of the month before's expenses as typed again for the days shown: the same amount and way,
 * on the same day of the month. Cash from the drawer leaves the one open now, so it's paid today;
 * in a month that's over, or without a drawer, it starts as other cash. The bill's number and
 * photo were that bill's, and its note may name that month ("November rent"): left out.
 */
export function repeatDraft(
  was: Expense,
  days: DayRange,
  { today, calendar, drawer }: { today: string; calendar: Calendar; drawer: boolean },
): ExpenseDraft {
  const fromDrawer = was.method === 'drawer' && drawer && days.to === today;
  return {
    ...expenseDraft(today, was),
    day: fromDrawer ? today : sameDay(was.day, days, calendar),
    method: was.method === 'drawer' && !fromDrawer ? 'cash' : was.method,
    billNumber: '',
    note: '',
  };
}

/** The tax in a changed amount: the same share of it as the month before. */
export function sameTaxShare(was: Expense, amount: string): string {
  const typed = parseCost(amount);
  if (!was.tax || typed === null || was.amount <= 0) return '';
  return quantityText(Math.round((was.tax / was.amount) * typed * 100) / 100);
}

/** As the form's (expenseProblems), and the day is in the month shown. */
export function repeatProblems(
  draft: ExpenseDraft,
  days: DayRange,
  today: string,
  planDays: number | null,
): ReturnType<typeof expenseProblems> {
  const problems = expenseProblems(draft, today, undefined, planDays);
  const inMonth = draft.day >= days.from && draft.day <= days.to;
  return inMonth ? problems : { ...problems, day: 'day' };
}
