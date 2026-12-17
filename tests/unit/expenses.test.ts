import { describe, expect, it } from 'vitest';
import type { Expense } from '@/api/contracts';
import { createMoney } from '@/lib/money';
import {
  expenseDraft,
  expenseInput,
  expenseMethods,
  expenseMonths,
  expenseProblems,
  firstExpenseDay,
} from '@/lib/expenses';
import { testBranch } from '../apiState';

const TODAY = '2026-12-17';
const filled = {
  ...expenseDraft(TODAY),
  amount: '1,250.50',
  categoryId: 'c1',
  method: 'bank' as const,
};
const expense: Expense = {
  id: 'e1',
  day: '2025-01-05',
  category: { id: 'c1', name: 'Rent' },
  amount: 1250.5,
  tax: 10,
  method: 'drawer',
  paidTo: 'Landlord',
  added: { at: '2025-01-05T05:00:00Z' },
};

describe('the months Expenses opens on', () => {
  it('this month up to today, and all of last month', () => {
    expect(expenseMonths(TODAY, 'ad')).toEqual({
      thisMonth: { from: '2026-12-01', to: TODAY },
      lastMonth: { from: '2026-11-01', to: '2026-11-30' },
    });
    expect(expenseMonths('2027-01-01', 'ad').lastMonth).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('are Nepali months where the branch shows the Nepali calendar', () => {
    // 1 Poush 2083 is 16 December 2026; Mangsir 2083 is the 29 or 30 days before it.
    const { thisMonth, lastMonth } = expenseMonths(TODAY, 'bs');
    expect(thisMonth).toEqual({ from: '2026-12-16', to: TODAY });
    expect(lastMonth).toEqual({ from: '2026-11-17', to: '2026-12-15' });
  });

  it("stay within the package's History days, so the page never asks for what's refused", () => {
    // Basic keeps 30 days: on the 31st the month is a day longer, and last month is never whole.
    expect(expenseMonths('2026-12-31', 'ad', 30)).toEqual({
      thisMonth: { from: '2026-12-02', to: '2026-12-31' },
    });
    expect(expenseMonths(TODAY, 'ad', 47).lastMonth).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(expenseMonths(TODAY, 'ad', 46).lastMonth).toBeUndefined();
    expect(expenseMonths(TODAY, 'ad', 0).thisMonth).toEqual({ from: TODAY, to: TODAY });
    expect(firstExpenseDay(TODAY, 30)).toBe('2026-11-18');
    const on = (day: string) => expenseProblems({ ...filled, day }, TODAY, undefined, 30).day;
    expect([on('2026-11-17'), on('2026-11-18')]).toEqual(['day', undefined]);
  });
});

describe('the expense form', () => {
  it('asks for an amount, what for and how it was paid', () => {
    expect(expenseProblems(expenseDraft(TODAY), TODAY)).toEqual({
      amount: 'amount',
      category: 'category',
      method: 'method',
    });
    expect(expenseProblems(filled, TODAY)).toEqual({});
    for (const amount of ['0', '-5', 'ten', '1.234']) {
      expect(expenseProblems({ ...filled, amount }, TODAY).amount).toBe('amount');
    }
  });

  it('takes whole amounts only from the drawer: its cash is counted whole', () => {
    expect(expenseProblems({ ...filled, method: 'drawer' }, TODAY)).toEqual({ amount: 'whole' });
    expect(expenseProblems({ ...filled, method: 'drawer', amount: '1250' }, TODAY)).toEqual({});
  });

  it('takes today or a day up to a year back, and tax within the amount', () => {
    const day = (value: string) => expenseProblems({ ...filled, day: value }, TODAY).day;
    expect(firstExpenseDay(TODAY)).toBe('2025-12-17');
    expect([day('2026-12-18'), day('2025-12-16'), day('')]).toEqual(['day', 'day', 'day']);
    expect([day(TODAY), day('2025-12-17')]).toEqual([undefined, undefined]);
    expect(expenseProblems({ ...filled, tax: '1251' }, TODAY).tax).toBe('tax');
    expect(expenseProblems({ ...filled, tax: '143.87' }, TODAY).tax).toBeUndefined();
  });

  it('keeps an old day while correcting, and the amount and way once its drawer closed', () => {
    const draft = expenseDraft(TODAY, expense);
    expect(draft).toMatchObject({ amount: '1250.5', tax: '10', paidTo: 'Landlord' });
    expect(expenseProblems(draft, TODAY, expense)).toEqual({ amount: 'whole' });
    expect(expenseProblems(draft, TODAY, { ...expense, drawerClosed: true })).toEqual({});
  });

  it('sends what was typed, empty boxes left out', () => {
    expect(expenseInput({ ...filled, paidTo: '  ', note: ' June ' }, 'key')).toEqual({
      day: TODAY,
      categoryId: 'c1',
      amount: 1250.5,
      method: 'bank',
      note: 'June',
      photo: 'key',
    });
    expect(expenseInput(expenseDraft(TODAY), undefined)).toBeNull();
  });

  it('offers the drawer only where the branch runs one', () => {
    expect(expenseMethods(true)[0]).toBe('drawer');
    expect(expenseMethods(false)).not.toContain('drawer');
  });
});

it('writes an amount with its paisa only when it has some', () => {
  const money = createMoney(testBranch());
  expect(money.formatExact(1250)).toBe(money.format(1250));
  expect(money.formatExact(1250.5)).toMatch(/1,250\.50$/);
});
