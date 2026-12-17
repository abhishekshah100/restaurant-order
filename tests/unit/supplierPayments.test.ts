import { describe, expect, it } from 'vitest';
import {
  billDraft,
  billInput,
  billProblems,
  bySupplierUrgency,
  paymentDraft,
  paymentExtra,
  paymentInput,
  paymentProblems,
  paymentTarget,
  suppliersToPay,
  ticked,
} from '@/lib/supplierPayments';
import type { Receipt, SupplierBalance } from '@/types/purchasing';

const TODAY = '2026-12-17';
const bill = (id: string, due: number) => ({
  id,
  number: 1,
  receivedAt: '2026-12-10T06:00:00.000Z',
  amount: due,
  typed: false,
  returned: 0,
  due,
});
const account = {
  startedOn: '2026-12-01',
  owed: 1100.3,
  opening: { amount: 500, due: 500 },
  bills: [bill('a', 400.1), bill('b', 200.2)],
};
const draft = { ...paymentDraft(TODAY), amount: '600', method: 'bank' as const };

describe('what a payment is for', () => {
  it('everything owed until something is ticked', () => {
    expect(paymentTarget(account, draft)).toBe(1100.3);
    expect(paymentTarget(account, { bills: ['a', 'b'], opening: false })).toBe(600.3);
    expect(paymentTarget(account, { bills: ['b'], opening: true })).toBe(700.2);
  });

  it('fills the amount from what is ticked, and empties it when nothing is', () => {
    const a = ticked(account, draft, 'a');
    expect(a).toMatchObject({ bills: ['a'], amount: '400.1' });
    const both = ticked(account, a, 'opening');
    expect(both).toMatchObject({ bills: ['a'], opening: true, amount: '900.1' });
    expect(ticked(account, ticked(account, both, 'a'), 'opening')).toMatchObject({
      bills: [],
      opening: false,
      amount: '',
    });
  });

  it('counts what is paid beyond it', () => {
    expect(paymentExtra(account, draft)).toBe(0);
    expect(paymentExtra(account, { ...draft, bills: ['a'], amount: '450.3' })).toBe(50.2);
  });
});

describe('the payment form', () => {
  it('says what is missing', () => {
    expect(paymentProblems(paymentDraft(TODAY), account, TODAY)).toEqual({
      amount: 'amount',
      method: 'method',
    });
    expect(paymentProblems(draft, account, TODAY)).toEqual({});
  });

  it('takes whole amounts from the drawer, and days since the start', () => {
    expect(paymentProblems({ ...draft, method: 'drawer', amount: '10.5' }, account, TODAY)).toEqual(
      { amount: 'whole' },
    );
    for (const day of ['2026-11-30', '2026-12-18', '']) {
      expect(paymentProblems({ ...draft, day }, account, TODAY)).toEqual({ day: 'day' });
    }
  });

  it('asks when more than what is owed is typed', () => {
    const more = { ...draft, amount: '2000' };
    expect(paymentProblems(more, account, TODAY)).toEqual({ advance: 'advance' });
    expect(paymentProblems({ ...more, advance: true }, account, TODAY)).toEqual({});
    expect(paymentInput({ ...more, advance: true }, account)).toMatchObject({ advance: true });
    // Ticked, then the amount lowered: nothing extra to say.
    expect(paymentInput({ ...draft, advance: true }, account)).not.toHaveProperty('advance');
  });

  it('sends only what was filled in', () => {
    expect(paymentInput(draft, account)).toEqual({ day: TODAY, amount: 600, method: 'bank' });
    expect(
      paymentInput({ ...draft, reference: ' 004512 ', bills: ['a'], opening: true }, account),
    ).toEqual({
      day: TODAY,
      amount: 600,
      method: 'bank',
      reference: '004512',
      bills: ['a'],
      opening: true,
    });
    expect(paymentInput({ ...draft, method: null }, account)).toBeNull();
  });
});

describe("a delivery's bill", () => {
  const receipt = { billTotal: 1180, dueOn: '2026-12-30', invoiceNumber: 'A-1' } as Receipt;

  it('sends what changed, and null for what was emptied', () => {
    const was = billDraft(receipt);
    expect(billInput(was, receipt)).toBeNull();
    expect(billInput({ ...was, total: '1200', dueOn: '' }, receipt)).toEqual({
      total: 1200,
      dueOn: null,
    });
    expect(billInput({ ...was, total: ' ' }, receipt)).toEqual({ total: null });
  });

  it('needs an amount where something is typed', () => {
    expect(billProblems({ ...billDraft(receipt), total: 'abc' })).toEqual({ total: true });
    expect(billProblems({ ...billDraft(receipt), total: '' })).toEqual({});
  });
});

describe('suppliers in the order to pay them', () => {
  const supplier = (id: string, more: Partial<SupplierBalance>): SupplierBalance => ({
    id,
    name: id,
    owed: 0,
    credit: 0,
    overdue: 0,
    dueSoon: 0,
    openBills: 0,
    unconfirmed: 0,
    bought: 0,
    paid: 0,
    ...more,
  });
  const list = [
    supplier('settled', {}),
    supplier('ahead', { credit: 10 }),
    supplier('noDay', { owed: 900 }),
    supplier('soon', { owed: 50, dueSoon: 50, nextDue: '2026-12-20' }),
    supplier('later', { owed: 70, nextDue: '2027-01-20' }),
    supplier('late', { owed: 20, overdue: 20, nextDue: '2026-12-01' }),
  ];

  it('late first, settled last', () => {
    expect(bySupplierUrgency(list).map((s) => s.id)).toEqual([
      'late',
      'soon',
      'later',
      'noDay',
      'ahead',
      'settled',
    ]);
    expect(suppliersToPay(list).map((s) => s.id)).toEqual(['late', 'soon']);
  });
});
