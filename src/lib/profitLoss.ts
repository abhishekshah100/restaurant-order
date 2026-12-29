import type { FoodLineKey, ProfitLossReport } from '@/api/contracts';
import { shiftDay, type DayRange } from './dayRange';
import { inNepaliTable, nepaliMonthName, nepaliMonthOf } from './nepaliCalendar';
import { monthStart, rangeText } from './salesReport';

/*
 * Reports › Profit & loss: which months it shows and compares, the statement's lines, and what to
 * check before trusting it. Pure, so the page, the print and the Excel file say the same.
 */

type Calendar = 'ad' | 'bs';

/* ---------- Months, in the branch's calendar ---------- */

/** The first day of the month after a month's first day (no month is longer than 32 days). */
const nextMonth = (first: string, calendar: Calendar) => monthStart(shiftDay(first, 32), calendar);

/** How many whole months some days are; 0 when they aren't whole months. */
export function wholeMonths({ from, to }: DayRange, calendar: Calendar): number {
  const after = shiftDay(to, 1);
  if (monthStart(from, calendar) !== from || monthStart(after, calendar) !== after) return 0;
  let months = 0;
  for (let first = from; first < after; first = nextMonth(first, calendar)) months += 1;
  return months;
}

/**
 * The months to compare some days with: as many, just before. None while the days still run (rent
 * and salaries may not be in), when they aren't whole months, or before `first`, the first day the
 * report can show.
 */
export function monthsBefore(
  days: DayRange,
  { today, first, calendar }: { today: string; first: string; calendar: Calendar },
): DayRange | null {
  const months = days.to < today ? wholeMonths(days, calendar) : 0;
  if (months === 0) return null;
  let { from } = days;
  for (let i = 0; i < months; i += 1) from = monthStart(shiftDay(from, -1), calendar);
  return from >= first ? { from, to: shiftDay(days.from, -1) } : null;
}

/** The month before and after the one shown (this month up to today), where there are; none for other days. */
export function monthSteps(
  days: DayRange,
  { today, first, calendar }: { today: string; first: string; calendar: Calendar },
): { before?: DayRange; after?: DayRange } {
  const start = monthStart(days.to, calendar);
  const next = nextMonth(start, calendar);
  const last = shiftDay(next, -1);
  if (days.from !== start || days.to !== (last < today ? last : today)) return {};
  const from = monthStart(shiftDay(start, -1), calendar);
  const end = shiftDay(nextMonth(next, calendar), -1);
  return {
    ...(from >= first ? { before: { from, to: shiftDay(start, -1) } } : {}),
    ...(next <= today ? { after: { from: next, to: end < today ? end : today } } : {}),
  };
}

/** "Mangsir 2083", "November 2026" for a whole month; other days as `rangeText` writes them. */
export function periodName(days: DayRange, calendar: Calendar): string {
  if (wholeMonths(days, calendar) !== 1) return rangeText(days.from, days.to, calendar);
  return calendar === 'bs' && inNepaliTable(days.from)
    ? nepaliMonthName(nepaliMonthOf(days.from))
    : new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(`${days.from}T12:00:00Z`),
      );
}

/* ---------- The statement ---------- */

type IncomeKey = Exclude<keyof ProfitLossReport['income'], 'total'>;

export type ProfitLineKey =
  | IncomeKey
  | FoodLineKey
  | 'category'
  | 'incomeTotal'
  | 'foodTotal'
  | 'grossProfit'
  | 'runningTotal'
  | 'netProfit';

/** One line, as it adds to what's left: money in is positive, a cost negative. */
export interface ProfitLine {
  /** Its own in the statement (a category's has its id). */
  id: string;
  key: ProfitLineKey;
  /** An expense category's name. */
  name?: string;
  kind: 'line' | 'sum' | 'result';
  /** Null: no figure (a cost isn't recorded). */
  now: number | null;
  /** The months before; null: no figure, or none that compares. */
  before: number | null;
  /** Of the days' income, in percent to one decimal; null without income. A cost's is positive. */
  share: number | null;
}

/** In the order they add up; refunds and what was left off bills are taken off. */
const INCOME: readonly { key: IncomeKey; minus?: true }[] = [
  { key: 'netSales' },
  { key: 'serviceCharge' },
  { key: 'deliveryFees' },
  { key: 'roundOff' },
  { key: 'other' },
  { key: 'refunds', minus: true },
  { key: 'waived', minus: true },
  { key: 'advancesKept' },
];

/**
 * Whether the food cost of the months before compares with these days': always as bought; as used
 * only where recipes covered what was sold then too (else it leaves part of the food out).
 */
export const foodCompares = (now: ProfitLossReport, before: ProfitLossReport): boolean =>
  now.food?.basis !== 'used' || before.food?.suggested === 'used';

/** Zero without a minus sign ("0", never "−0"). */
const less = (amount: number) => (amount === 0 ? 0 : -amount);

/**
 * The statement's lines, in order: income to its total, food cost to gross profit, running costs to
 * what's left. A line that was nothing in both spans is left out (the dishes sold always show).
 */
export function profitLines(
  now: ProfitLossReport,
  before: ProfitLossReport | null = null,
): ProfitLine[] {
  const income = now.income.total;
  const share = (amount: number | null) =>
    amount === null || income <= 0 ? null : Math.round((amount / income) * 1000) / 10;
  const compares = before !== null && foodCompares(now, before);

  const incomeLines = INCOME.map(({ key, minus }): ProfitLine => {
    const amount = (r: ProfitLossReport) => (minus ? less(r.income[key]) : r.income[key]);
    return {
      id: key,
      key,
      kind: 'line',
      now: amount(now),
      before: before && amount(before),
      share: share(amount(now)),
    };
  });

  const { food } = now;
  const foodLines = (food?.recorded ? food.lines : []).map(({ key, amount }): ProfitLine => {
    const was = compares && before.food?.recorded ? before.food.lines : null;
    return {
      id: key,
      key,
      kind: 'line',
      now: less(amount),
      before: was && less(was.find((l) => l.key === key)?.amount ?? 0),
      share: share(amount),
    };
  });

  // Every category of either span: these days' largest first, then what only the others had.
  const spent = now.running.categories;
  const was = before?.running.recorded ? before.running.categories : [];
  const categories = [...spent, ...was.filter((c) => !spent.some((s) => s.id === c.id))];
  const runningLines = categories.map(({ id, name }): ProfitLine => {
    const amount = spent.find((c) => c.id === id)?.amount ?? 0;
    return {
      id: `category-${id}`,
      key: 'category',
      name,
      kind: 'line',
      now: less(amount),
      before: before?.running.recorded ? less(was.find((c) => c.id === id)?.amount ?? 0) : null,
      share: share(amount),
    };
  });

  const total = (
    key: ProfitLineKey,
    kind: 'sum' | 'result',
    amount: number | null,
    earlier: number | null,
    cost = false,
  ): ProfitLine => ({
    id: key,
    key,
    kind,
    now: amount === null || !cost ? amount : less(amount),
    before: earlier === null || !cost ? earlier : less(earlier),
    share: share(amount),
  });
  const foodBefore = compares && before.food?.recorded ? before.food.total : null;
  const shown = (l: ProfitLine) => l.key === 'netSales' || !!l.now || !!l.before;

  return [
    ...incomeLines.filter(shown),
    total('incomeTotal', 'sum', income, before && before.income.total),
    ...(food
      ? [
          ...foodLines.filter(shown),
          total('foodTotal', 'sum', food.recorded ? food.total : null, foodBefore, true),
          total('grossProfit', 'result', now.grossProfit, compares ? before.grossProfit : null),
        ]
      : []),
    ...runningLines.filter(shown),
    total(
      'runningTotal',
      'sum',
      now.running.recorded ? now.running.total : null,
      before?.running.recorded ? before.running.total : null,
      true,
    ),
    total('netProfit', 'result', now.netProfit, compares ? before.netProfit : null),
  ];
}

/* ---------- Check these first ---------- */

export type ProfitCheck =
  /** A cost nothing was recorded for: no profit figure without it. */
  | { key: 'noFood' | 'noRunning' | 'onlyDrawer' }
  | { key: 'unfinished' }
  /** Costs the months before had and these days don't, the largest first. */
  | { key: 'absent'; categories: { name: string; amount: number }[] }
  /** Food cost and the branch's target, as shares of dish sales in percent. */
  | { key: 'lowFood'; percent: number; target: number }
  | { key: 'unpriced' | 'noRecipe' | 'noCost'; count: number }
  | { key: 'paidOut' | 'unpaid'; count: number; amount: number }
  /** What closed drawers had against what they should have (short: negative). */
  | { key: 'drawer'; amount: number };

/** Food cost under this part of the branch's target looks as if some of it isn't recorded. */
const LOW_FOOD = 0.5;

/**
 * What could make the figures wrong, the most serious first; only what applies. `before`: the
 * months they're compared with, when they are.
 */
export function profitChecks(
  now: ProfitLossReport,
  before: ProfitLossReport | null = null,
): ProfitCheck[] {
  const { food, running, checks, income } = now;
  const list: ProfitCheck[] = [];
  if (now.missing.includes('food')) list.push({ key: 'noFood' });
  if (now.missing.includes('running')) list.push({ key: 'noRunning' });
  if (now.checks.onlyDrawerCosts) list.push({ key: 'onlyDrawer' });
  if (now.unfinished) list.push({ key: 'unfinished' });

  if (before && running.recorded) {
    const absent = before.running.categories.filter(
      (c) => c.amount > 0 && !running.categories.some((n) => n.id === c.id && n.amount > 0),
    );
    if (absent.length > 0) {
      list.push({
        key: 'absent',
        categories: absent.map(({ name, amount }) => ({ name, amount })),
      });
    }
  }
  // As used where recipes miss part of what was sold, food is low for that reason: the page says so
  // where the way of counting is chosen.
  const partly = food?.basis === 'used' && food.suggested === 'bought';
  if (food?.recorded && !now.unfinished && !partly && income.netSales > 0) {
    const percent = (food.total / income.netSales) * 100;
    const target = food.targetBp / 100;
    if (percent < target * LOW_FOOD) {
      list.push({ key: 'lowFood', percent: Math.round(percent), target: Math.round(target) });
    }
  }
  if (checks.unpricedDeliveries > 0) {
    list.push({ key: 'unpriced', count: checks.unpricedDeliveries });
  }
  // Recipes and ingredients' costs only matter to food counted as used.
  if (food?.basis === 'used') {
    if (checks.dishesWithoutRecipe > 0) {
      list.push({ key: 'noRecipe', count: checks.dishesWithoutRecipe });
    }
    if (checks.ingredientsWithoutCost > 0) {
      list.push({ key: 'noCost', count: checks.ingredientsWithoutCost });
    }
  }
  if (checks.paidOut.count > 0) list.push({ key: 'paidOut', ...checks.paidOut });
  if (checks.unpaid.count > 0) list.push({ key: 'unpaid', ...checks.unpaid });
  if (checks.drawerDifference !== 0) list.push({ key: 'drawer', amount: checks.drawerDifference });
  return list;
}
