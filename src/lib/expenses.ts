import type { EditExpenseRequest, Expense, ExpenseMethod } from '@/api/contracts';
import type { DayRange } from './dayRange';
import { isDayKey, shiftDay } from './dayRange';
import { parseCost, quantityText } from './inventory';
import { inNepaliTable, nepaliMonthDays, nepaliMonthOf } from './nepaliCalendar';

/*
 * Expenses (Admin › Expenses): the months it opens on, the ways an expense is paid, and the form
 * as typed against what the API takes.
 */

/** The server's: an expense can be recorded up to a year late. */
const DAYS_BACK = 365;

/** The first of the package's History days (`planDays`, today counted); none without a limit. */
const firstPlanDay = (today: string, planDays: number | null): string | undefined =>
  planDays === null ? undefined : shiftDay(today, -Math.max(planDays - 1, 0));

/** The first day an expense can be recorded on: where it can still be seen. */
export function firstExpenseDay(today: string, planDays: number | null = null): string {
  const year = shiftDay(today, -DAYS_BACK);
  const plan = firstPlanDay(today, planDays);
  return plan && plan > year ? plan : year;
}

/**
 * This month up to today, and all of last month, in the calendar the branch shows. Within the
 * package's History days (`planDays`): this month starts no earlier, and last month is left out
 * unless all of it can be seen (part of it would read as its total).
 */
export function expenseMonths(
  today: string,
  calendar: 'ad' | 'bs',
  planDays: number | null = null,
): { thisMonth: DayRange; lastMonth?: DayRange } {
  const first = firstPlanDay(today, planDays) ?? '';
  const firstOf = (day: string): string =>
    calendar === 'bs' && inNepaliTable(day)
      ? nepaliMonthDays(nepaliMonthOf(day))[0]!
      : `${day.slice(0, 8)}01`;
  const from = firstOf(today);
  const lastTo = shiftDay(from, -1);
  const lastFrom = firstOf(lastTo);
  return {
    thisMonth: { from: from < first ? first : from, to: today },
    ...(lastFrom >= first ? { lastMonth: { from: lastFrom, to: lastTo } } : {}),
  };
}

/** The ways to pay an expense: from the drawer only where the branch runs one. */
export const expenseMethods = (drawer: boolean): ExpenseMethod[] =>
  drawer ? ['drawer', 'cash', 'bank', 'card', 'wallet'] : ['cash', 'bank', 'card', 'wallet'];

/** The form as typed. */
export interface ExpenseDraft {
  amount: string;
  categoryId: string;
  method: ExpenseMethod | null;
  day: string;
  paidTo: string;
  billNumber: string;
  tax: string;
  note: string;
}

export const expenseDraft = (today: string, from?: Expense): ExpenseDraft => ({
  amount: from ? quantityText(from.amount) : '',
  categoryId: from?.category.id ?? '',
  method: from?.method ?? null,
  day: from?.day ?? today,
  paidTo: from?.paidTo ?? '',
  billNumber: from?.billNumber ?? '',
  tax: from?.tax !== undefined ? quantityText(from.tax) : '',
  note: from?.note ?? '',
});

export type ExpenseProblem = 'amount' | 'whole' | 'category' | 'method' | 'day' | 'tax';

/**
 * What's wrong with each box, if anything. Cash from the drawer is whole: its notes and coins are
 * counted in whole amounts at close, so paisa would show as a difference. Of an expense being corrected (`was`): its day can
 * stay however old it is, and once its drawer closed its amount and way stay, so they aren't
 * checked.
 */
export function expenseProblems(
  draft: ExpenseDraft,
  today: string,
  was?: Expense,
  planDays: number | null = null,
): Partial<Record<'amount' | 'category' | 'method' | 'day' | 'tax', ExpenseProblem>> {
  const amount = parseCost(draft.amount);
  const tax = draft.tax.trim() ? parseCost(draft.tax) : 0;
  const problems: ReturnType<typeof expenseProblems> = {};
  if (!was?.drawerClosed) {
    if (amount === null || amount <= 0) problems.amount = 'amount';
    else if (draft.method === 'drawer' && !Number.isInteger(amount)) problems.amount = 'whole';
    if (draft.method === null) problems.method = 'method';
  }
  if (!draft.categoryId) problems.category = 'category';
  const dayFits =
    isDayKey(draft.day) && draft.day <= today && draft.day >= firstExpenseDay(today, planDays);
  if (!dayFits && draft.day !== was?.day) problems.day = 'day';
  if (tax === null || (amount !== null && tax > amount)) problems.tax = 'tax';
  return problems;
}

/** The request for a checked form; `photo` is the bill photo's key. */
export function expenseInput(
  draft: ExpenseDraft,
  photo: string | undefined,
): EditExpenseRequest | null {
  const amount = parseCost(draft.amount);
  if (amount === null || draft.method === null) return null;
  const tax = draft.tax.trim() ? parseCost(draft.tax) : null;
  const text = (key: 'paidTo' | 'billNumber' | 'note') =>
    draft[key].trim() ? { [key]: draft[key].trim() } : {};
  return {
    day: draft.day,
    categoryId: draft.categoryId,
    amount,
    method: draft.method,
    ...(tax ? { tax } : {}),
    ...text('paidTo'),
    ...text('billNumber'),
    ...text('note'),
    ...(photo ? { photo } : {}),
  };
}
