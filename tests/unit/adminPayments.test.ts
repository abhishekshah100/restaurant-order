import { describe, expect, it } from 'vitest';
import { digitsOnly, parseAmount } from '@/components/admin/payments/PaymentFields';
import { paymentHistoryPath, paymentsPath } from '@/lib/adminNav';
import {
  changeDue,
  dueGroups,
  dueSections,
  filterEntries,
  filterGroups,
  ledgerOf,
  parsePaymentsView,
  refundable,
  splitShares,
  tipFor,
} from '@/lib/adminPayments';
import type { Order, PaymentTransaction } from '@/types/order';
import type { BillRequest } from '@/types/service';

/* The Payments page's logic: the ledger, the day's money, what's to collect, splitting, tips, CSV. */

const order = (id: string, fields: Partial<Order>): Order =>
  ({
    id,
    branchId: 'blr-indiranagar',
    mode: 'dineIn',
    customerName: 'Guest',
    placedBy: 'other',
    placedAt: '2026-10-15T13:00:00.000Z',
    status: 'served',
    items: [],
    itemTotal: 500,
    total: 500,
    payment: { method: 'counter', status: 'unpaid' },
    timeline: [],
    ...fields,
  }) as Order;

const tx = (fields: Partial<PaymentTransaction> & Pick<PaymentTransaction, 'id'>) =>
  ({
    kind: 'payment',
    amount: 500,
    channel: 'inPerson',
    method: 'cash',
    at: '2026-10-15T14:00:00.000Z',
    ...fields,
  }) as PaymentTransaction;

// Paid 300 in cash with a 20 tip, then 200 by card; 50 given back in cash.
const split = order('A101', {
  table: 5,
  customerName: 'Priya',
  payment: {
    method: 'counter',
    status: 'paid',
    refundAmount: 50,
    transactions: [
      tx({ id: 'A101-T1', amount: 300, tip: 20, by: 'Abhishek' }),
      tx({ id: 'A101-T2', amount: 200, method: 'card', at: '2026-10-15T14:05:00.000Z' }),
      tx({
        id: 'A101-T3',
        kind: 'refund',
        amount: 50,
        reason: 'wrongItem',
        status: 'done',
        at: '2026-10-15T14:10:00.000Z',
      }),
    ],
  },
});
// Paid online before transactions were recorded.
const legacy = order('A102', {
  mode: 'delivery',
  total: 400,
  payment: { method: 'online', status: 'paid', transactionRef: 'UPI 123' },
});
// Cancelled after paying online: the refund is on its way.
const cancelled = order('A103', {
  status: 'cancelled',
  total: 450,
  payment: { method: 'online', status: 'refund-started', refundAmount: 450 },
});
const tableTwelve = order('A104', { table: 12, total: 600, placedAt: '2026-10-15T12:00:00.000Z' });
const tableTwelveAgain = order('A105', {
  table: 12,
  total: 300,
  placedAt: '2026-10-15T12:30:00.000Z',
  payment: { method: 'counter', status: 'unpaid', paid: 100 },
});
const tableSeven = order('A106', { table: 7, total: 250, placedAt: '2026-10-15T13:30:00.000Z' });
const pickup = order('A107', {
  mode: 'takeaway',
  total: 350,
  customerName: 'Meera',
  placedAt: '2026-10-15T11:00:00.000Z',
});
const all = [split, legacy, cancelled, tableTwelve, tableTwelveAgain, tableSeven, pickup];

describe('the ledger', () => {
  it("uses what the server recorded, else works it out from the order's payment", () => {
    expect(ledgerOf(split)).toBe(split.payment.transactions);
    expect(ledgerOf(legacy)).toEqual([
      expect.objectContaining({
        kind: 'payment',
        amount: 400,
        channel: 'online',
        transactionRef: 'UPI 123',
      }),
    ]);
    expect(ledgerOf(cancelled)).toEqual([
      expect.objectContaining({ kind: 'payment', amount: 450 }),
      expect.objectContaining({
        kind: 'refund',
        amount: 450,
        reason: 'cancelled',
        status: 'started',
      }),
    ]);
    expect(ledgerOf(tableTwelveAgain)).toEqual([
      expect.objectContaining({ kind: 'payment', amount: 100, channel: 'inPerson' }),
    ]);
    expect(ledgerOf(tableTwelve)).toEqual([]);
  });

  it('refunds what was paid and not given back yet; nothing on a cancelled order', () => {
    expect(refundable(split)).toBe(450);
    expect(refundable(legacy)).toBe(400);
    expect(refundable(tableTwelveAgain)).toBe(100);
    expect(refundable(cancelled)).toBe(0);
    expect(refundable(tableTwelve)).toBe(0);
  });

  it('lists every payment and refund newest first, and filters by method, channel and search', () => {
    // Every order's payments and refunds, newest first.
    const entries = all
      .flatMap((o) => ledgerOf(o).map((t) => ({ ...t, order: o })))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id));
    expect(entries[0]!.id).toBe('A101-T3');
    expect(entries.map((e) => e.order.id)).toContain('A102');
    const by = (filters: Partial<Parameters<typeof filterEntries>[1]>) =>
      filterEntries(entries, { method: 'all', channel: 'all', query: '', ...filters }).map(
        (e) => e.id,
      );
    expect(by({ method: 'card' })).toEqual(['A101-T2']);
    expect(by({ channel: 'online' })).toEqual(['A103-refund', 'A103-paid', 'A102-paid']);
    expect(by({ query: 'priya' })).toHaveLength(3);
    expect(by({ query: 'upi 1' })).toEqual(['A102-paid']);
    expect(by({ query: 'abhishek' })).toEqual(['A101-T1']);
    // Table 5's three, and order A105's.
    expect(by({ query: '5' })).toHaveLength(4);
  });
});

describe('a bill partly left', () => {
  it('can only refund what was taken', () => {
    // ₹401 due: ₹400 taken in cash, ₹1 left (no change).
    const waived = order('A108', {
      total: 401,
      payment: {
        method: 'counter',
        status: 'paid',
        transactions: [tx({ id: 'A108-T1', amount: 400, waived: 1, waiveReason: 'noChange' })],
      },
    });
    expect(refundable(waived)).toBe(400);
  });
});

describe('to collect', () => {
  const asked: BillRequest = {
    id: 'R1',
    kind: 'bill',
    scope: 'table',
    table: 7,
    sessionId: 's',
    requestedAt: '2026-10-15T13:40:00.000Z',
    balance: 250,
  };

  it('makes each order its own bill, with its table; asked for the bill first, then oldest first', () => {
    const groups = dueGroups(all, [asked]);
    expect(groups.map((g) => g.key)).toEqual([
      'table-7-A106',
      'order-A107',
      'table-12-A104',
      'table-12-A105',
    ]);
    // Two orders at table 12 (a New order): two bills, not one.
    expect(groups[3]).toMatchObject({ kind: 'table', table: 12, due: 200, paid: 100 });
    expect(groups[3]!.kind === 'table' && groups[3]!.orders.map((o) => o.id)).toEqual(['A105']);
    expect(groups[0]).toMatchObject({ request: asked });
  });

  it("puts a guest's bill request on their own orders, else on every order at the table", () => {
    const mine = order('A110', { table: 4, sessionId: 'g1', placedAt: '2026-10-15T13:00:00.000Z' });
    const theirs = order('A111', {
      table: 4,
      sessionId: 'g2',
      placedAt: '2026-10-15T13:10:00.000Z',
    });
    const fromG1 = { ...asked, id: 'R2', table: 4, sessionId: 'g1' };
    expect(
      dueGroups([mine, theirs], [fromG1]).map((g) => [g.key, g.kind === 'table' && g.request?.id]),
    ).toEqual([
      ['table-4-A110', 'R2'],
      ['table-4-A111', undefined],
    ]);
    const fromStaff = { ...fromG1, sessionId: 'nobody' };
    expect(
      dueGroups([mine, theirs], [fromStaff]).map((g) => g.kind === 'table' && g.request?.id),
    ).toEqual(['R2', 'R2']);
  });

  it("collects a dine-in bill left from days ago on its own, not with the table's", () => {
    const groups = dueGroups(all, [], (o) => o.id !== 'A104');
    expect(groups.map((g) => g.key)).toContain('order-A104');
    const twelve = groups.find((g) => g.key === 'table-12-A105');
    expect(twelve?.kind === 'table' && twelve.orders.map((o) => o.id)).toEqual(['A105']);
    expect(
      filterGroups(groups, '12')
        .map((g) => g.key)
        .sort(),
    ).toEqual(['order-A104', 'table-12-A105']);
  });

  it('searches by table, order or guest', () => {
    const groups = dueGroups(all);
    expect(filterGroups(groups, '12').map((g) => g.key)).toEqual([
      'table-12-A104',
      'table-12-A105',
    ]);
    expect(filterGroups(groups, 'meera').map((g) => g.key)).toEqual(['order-A107']);
    expect(filterGroups(groups, 'a105').map((g) => g.key)).toEqual(['table-12-A105']);
    expect(filterGroups(groups, '')).toHaveLength(4);
  });
});

describe('collecting', () => {
  it('splits a bill evenly, the last share taking the odd paisa', () => {
    expect(splitShares(100, 3, 100)).toEqual([33.33, 33.33, 33.34]);
    expect(splitShares(525, 2, 100)).toEqual([262.5, 262.5]);
    expect(splitShares(80, 1, 100)).toEqual([80]);
  });

  it('works out tips and change', () => {
    expect(tipFor(525, 10, 100)).toBe(52.5);
    expect(tipFor(333, 5, 1)).toBe(17);
    expect(changeDue(1000, 852.5, 100)).toBe(147.5);
    expect(changeDue(800, 852.5, 100)).toBeNull();
  });

  it('opens on the view in the address', () => {
    expect(parsePaymentsView('refunds')).toBe('refunds');
    expect(parsePaymentsView('nope')).toBe('collect');
    expect(paymentsPath()).toBe('/admin/dashboard/payments/');
    expect(paymentHistoryPath()).toBe('/admin/dashboard/payments/history/');
    expect(paymentHistoryPath({ from: '2026-11-01', to: '2026-11-10' }, 'refunds')).toBe(
      '/admin/dashboard/payments/history/?from=2026-11-01&to=2026-11-10&view=refunds',
    );
    expect(paymentsPath('transactions')).toBe('/admin/dashboard/payments/?view=transactions');
    expect(paymentsPath('refunds', { from: '2026-10-20', to: '2026-10-25' })).toBe(
      '/admin/dashboard/payments/?view=refunds&from=2026-10-20&to=2026-10-25',
    );
  });
});

describe('amounts typed in', () => {
  it('takes whole amounts only: letters, symbols and decimals never make one', () => {
    expect(parseAmount('1250')).toBe(1250);
    expect(parseAmount('1,250')).toBe(1250);
    for (const text of ['', 'abc', '12a', '₹500', '-5', '12.50', '1e3', '@#!']) {
      expect(parseAmount(text)).toBeNull();
    }
    expect(digitsOnly('a1b2-3.4₹!')).toBe('1234');
    expect(digitsOnly('abc')).toBe('');
  });
});

describe('the bills to collect, grouped', () => {
  const request: BillRequest = {
    id: 'R1',
    kind: 'bill',
    scope: 'table',
    table: 3,
    sessionId: 's',
    requestedAt: '2026-10-15T13:40:00.000Z',
    balance: 300,
  };
  const all = [
    // Days ago, at a table nobody asked from: from earlier days.
    order('A1', { table: 9, total: 400, placedAt: '2026-10-12T13:00:00.000Z' }),
    // Asked for the bill (an older order there too): asked, whatever its age.
    order('A2', { table: 3, total: 300, placedAt: '2026-10-14T20:00:00.000Z' }),
    order('A3', { mode: 'takeaway', table: undefined, total: 250 }),
    order('A4', { table: 5, total: 150, placedAt: '2026-10-15T12:00:00.000Z' }),
  ];
  const earlier = (since: string) => since < '2026-10-15';

  it('puts asked first, then today, then earlier days, and totals every bill', () => {
    const s = dueSections(dueGroups(all, [request]), earlier);
    expect(s.asked.map((g) => g.key)).toEqual(['table-3-A2']);
    expect(s.today.map((g) => g.key)).toEqual(['table-5-A4', 'order-A3']);
    expect(s.earlier.map((g) => g.key)).toEqual(['table-9-A1']);
    // To collect is the whole list (1,100), not only today's orders.
    expect(s.total).toBe(1100);
    expect(s.earlierTotal).toBe(400);
  });

  it('is all empty with nothing due', () => {
    const s = dueSections([], earlier);
    expect([s.asked, s.today, s.earlier, s.total, s.earlierTotal]).toEqual([[], [], [], 0, 0]);
  });
});
