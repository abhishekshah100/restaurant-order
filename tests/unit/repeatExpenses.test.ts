import { describe, expect, it } from 'vitest';
import type { Expense } from '@/api/contracts';
import {
  monthToRepeat,
  monthWord,
  repeatDraft,
  repeatOffers,
  repeatProblems,
  sameTaxShare,
} from '@/lib/repeatExpenses';

const TODAY = '2026-12-17';
const THIS_MONTH = { from: '2026-12-01', to: TODAY };
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };

let made = 0;
/** An expense of the month before, unless said otherwise. */
const paid = (category: string, amount: number, more: Partial<Expense> = {}): Expense => ({
  id: `e${(made += 1)}`,
  day: '2026-11-02',
  category: { id: category, name: category },
  amount,
  method: 'bank',
  added: { at: '2026-11-02T05:00:00Z' },
  ...more,
});
const names = (offers: ReturnType<typeof repeatOffers>) =>
  offers.map(({ was }) => `${was.category.name} ${was.paidTo ?? was.amount}`);

describe('the month whose costs are offered again', () => {
  const of = (days: { from: string; to: string }, more = {}) =>
    monthToRepeat(days, { today: TODAY, calendar: 'ad', planDays: null, ...more });

  it('is the one before the month shown: this month so far, or a past one whole', () => {
    expect(of(THIS_MONTH)).toEqual(NOVEMBER);
    expect(of(NOVEMBER)).toEqual({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('is a Nepali month where the branch shows the Nepali calendar', () => {
    // 1 Poush 2083 is 16 December 2026.
    expect(of({ from: '2026-12-16', to: TODAY }, { calendar: 'bs' })).toEqual({
      from: '2026-11-17',
      to: '2026-12-15',
    });
    expect(of(THIS_MONTH, { calendar: 'bs' })).toBeUndefined();
  });

  it('is none for other days', () => {
    expect(of({ from: '2026-12-01', to: '2026-12-10' })).toBeUndefined();
    expect(of({ from: '2026-10-01', to: '2026-11-30' })).toBeUndefined();
    expect(of({ from: TODAY, to: TODAY })).toBeUndefined();
  });

  it('is none when part of it is out of sight, or the month shown is too long ago to add to', () => {
    expect(of(THIS_MONTH, { planDays: 47 })).toEqual(NOVEMBER);
    expect(of(THIS_MONTH, { planDays: 46 })).toBeUndefined();
    expect(of({ from: '2026-01-01', to: '2026-01-31' })).toBeDefined();
    expect(of({ from: '2025-12-01', to: '2025-12-31' })).toBeUndefined();
  });
});

it('names a month alone, in the calendar shown', () => {
  expect([monthWord('2026-11-01', 'ad'), monthWord('2026-11-17', 'bs')]).toEqual([
    'November',
    'Mangsir',
  ]);
});

describe('what is offered again', () => {
  it('what the month shown lacks, the largest categories first', () => {
    const before = [paid('Internet', 1500), paid('Rent', 45000), paid('Electricity', 8200)];
    expect(names(repeatOffers(before, []))).toEqual([
      'Rent 45000',
      'Electricity 8200',
      'Internet 1500',
    ]);
    // A bill of another amount is still this month's bill.
    expect(names(repeatOffers(before, [paid('Electricity', 9100)]))).toEqual([
      'Rent 45000',
      'Internet 1500',
    ]);
  });

  it('leaves out cancelled ones and hidden categories; one cancelled this month is offered again', () => {
    const cancelled = { at: '2026-11-03T05:00:00Z', reason: 'Added twice' };
    const before = [paid('Rent', 45000), paid('Water', 900, { cancelled }), paid('Old', 100)];
    const now = [paid('Rent', 45000, { cancelled })];
    expect(names(repeatOffers(before, now, new Set(['Old'])))).toEqual(['Rent 45000']);
  });

  it('knows the rent whoever it says took it: a category paid once is there once', () => {
    const before = [paid('Rent', 45000, { paidTo: 'Landlord' })];
    expect(repeatOffers(before, [paid('Rent', 45000)])).toEqual([]);
    expect(repeatOffers(before, [paid('Rent', 46000, { paidTo: 'Mr Shrestha' })])).toEqual([]);
  });

  it('tells salaries apart by name, however it is typed', () => {
    const before = [
      paid('Salaries', 18000, { paidTo: 'Ram Bahadur' }),
      paid('Salaries', 15000, { paidTo: 'Sita' }),
      paid('Salaries', 12000, { paidTo: 'हरि' }),
    ];
    const now = [paid('Salaries', 18500, { paidTo: ' ram-bahadur ' })];
    expect(names(repeatOffers(before, now))).toEqual(['Salaries Sita', 'Salaries हरि']);
  });

  it('without names, takes away the closest amounts, one for one', () => {
    const before = [paid('Salaries', 18000), paid('Salaries', 15000), paid('Salaries', 12000)];
    expect(names(repeatOffers(before, [paid('Salaries', 15500)]))).toEqual([
      'Salaries 18000',
      'Salaries 12000',
    ]);
    const named = [paid('Salaries', 12000, { paidTo: 'Hari' }), paid('Salaries', 18000)];
    expect(names(repeatOffers(before, named))).toEqual(['Salaries 15000']);
  });

  it('points out what may be the same under another name, on the closest in amount', () => {
    const before = [
      paid('Internet', 1500, { paidTo: 'WorldLink' }),
      paid('Internet', 900, { paidTo: 'NTC' }),
    ];
    const maybe = (now: Expense[]) => repeatOffers(before, now).map((o) => o.maybe?.paidTo);
    expect(maybe([paid('Internet', 1450, { paidTo: 'Wordlink' })])).toEqual([
      'Wordlink',
      undefined,
    ]);
    // The other one, by its name: nothing to point out.
    expect(maybe([paid('Internet', 900, { paidTo: 'ntc' })])).toEqual([undefined]);
  });

  it('marks what was bought again and again, not salaries paid on one or two days', () => {
    const on = (category: string, days: number[]) =>
      days.map((d) => paid(category, 1900, { day: `2026-11-${String(d).padStart(2, '0')}` }));
    const before = [...on('Gas', [3, 11, 24]), ...on('Salaries', [2, 2, 2, 5])];
    const often = (category: string) =>
      repeatOffers(before, [])
        .filter((o) => o.was.category.id === category)
        .map((o) => o.often);
    expect(often('Gas')).toEqual([true, true, true]);
    expect(often('Salaries')).toEqual([false, false, false, false]);
    // Still so once this month has some of them.
    expect(repeatOffers(before, on('Gas', [1, 2])).find((o) => o.often)).toBeDefined();
  });
});

describe('a cost typed again', () => {
  const ad = { today: TODAY, calendar: 'ad', drawer: true } as const;

  it('has the same amount and way, on the same day, without that bill’s number and note', () => {
    const was = paid('Rent', 45000.5, {
      paidTo: 'Landlord',
      billNumber: '118',
      note: 'November rent',
      photo: 'key',
      tax: 100,
    });
    expect(repeatDraft(was, THIS_MONTH, ad)).toEqual({
      amount: '45000.5',
      categoryId: 'Rent',
      method: 'bank',
      day: '2026-12-02',
      paidTo: 'Landlord',
      billNumber: '',
      tax: '100',
      note: '',
    });
  });

  it('never after today, and on the last day of a shorter month', () => {
    expect(repeatDraft(paid('Rent', 1, { day: '2026-11-28' }), THIS_MONTH, ad).day).toBe(TODAY);
    expect(repeatDraft(paid('Rent', 1, { day: '2026-10-31' }), NOVEMBER, ad).day).toBe(
      '2026-11-30',
    );
  });

  it('counts the day in the Nepali month where the branch shows it', () => {
    // 5 Kartik 2083 is 22 October 2026; 5 Mangsir is 21 November.
    const mangsir = { from: '2026-11-17', to: '2026-12-15' };
    const was = paid('Rent', 1, { day: '2026-10-22' });
    expect(repeatDraft(was, mangsir, { ...ad, calendar: 'bs' }).day).toBe('2026-11-21');
  });

  it('takes cash from the drawer today; else it starts as other cash', () => {
    const was = paid('Water', 900, { method: 'drawer' });
    expect(repeatDraft(was, THIS_MONTH, ad)).toMatchObject({ method: 'drawer', day: TODAY });
    expect(repeatDraft(was, NOVEMBER, ad)).toMatchObject({ method: 'cash', day: '2026-11-02' });
    expect(repeatDraft(was, THIS_MONTH, { ...ad, drawer: false })).toMatchObject({
      method: 'cash',
      day: '2026-12-02',
    });
  });

  it('keeps the tax’s share as the amount changes', () => {
    const was = paid('Internet', 1130, { tax: 130 });
    expect([sameTaxShare(was, '1130'), sameTaxShare(was, '2,260')]).toEqual(['130', '260']);
    expect([sameTaxShare(was, ''), sameTaxShare(paid('Rent', 1), '5')]).toEqual(['', '']);
  });

  it('is checked as the form is, and stays in the month shown', () => {
    const draft = repeatDraft(paid('Rent', 45000), THIS_MONTH, ad);
    const problems = (change: object) =>
      repeatProblems({ ...draft, ...change }, THIS_MONTH, TODAY, null);
    expect(problems({})).toEqual({});
    expect(problems({ day: '2026-11-30' })).toEqual({ day: 'day' });
    expect(problems({ day: '2026-12-18' })).toEqual({ day: 'day' });
    expect(problems({ amount: '' })).toEqual({ amount: 'amount' });
    expect(problems({ amount: '10.5', method: 'drawer' })).toEqual({ amount: 'whole' });
  });
});
