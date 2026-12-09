import { describe, expect, it } from 'vitest';
import type { HistoryTransaction, PaymentHistoryResponse } from '@/api/contracts';
import { moneyLines } from '@/components/admin/payments/historyLines';

const tx = (id: string, at: string): HistoryTransaction => ({
  id,
  orderId: id,
  mode: 'dineIn',
  table: 3,
  customerName: 'Meera',
  kind: 'payment',
  method: 'cash',
  channel: 'inPerson',
  amount: 100,
  at,
});

const page = (
  transactions: HistoryTransaction[],
  advances: PaymentHistoryResponse['advances'] = [],
): PaymentHistoryResponse => ({
  from: '2026-12-08',
  to: '2026-12-08',
  summary: {
    collected: 0,
    refunds: 0,
    refundsPending: 0,
    net: 0,
    tips: 0,
    waived: 0,
    payments: 0,
    refundCount: 0,
    online: 0,
    inPerson: 0,
    cashTaken: 0,
    byMethod: [],
  },
  transactions,
  advances,
  matching: transactions.length,
});

const advance = {
  booking: 'R1001',
  kind: 'payment' as const,
  guestName: 'Rohan',
  table: 5,
  method: 'upi',
  amount: 2000,
  at: '2026-12-08T10:00:00.000Z',
};

describe('moneyLines', () => {
  it('puts the advances among the payments by time, as rows with their booking', () => {
    const lines = moneyLines(
      [
        page(
          [tx('A-T1', '2026-12-08T12:00:00.000Z'), tx('B-T1', '2026-12-08T09:00:00.000Z')],
          [advance],
        ),
      ],
      false,
    );
    expect(lines.map((l) => l.id)).toEqual(['A-T1', 'R1001-payment', 'B-T1']);
    expect(lines[1]).toMatchObject({
      method: 'upi',
      bookingAdvance: true,
      order: { id: 'R1001', customerName: 'Rohan', table: 5 },
    });
  });

  it('holds back advances older than what is loaded while more pages are to come', () => {
    const pages = [page([tx('A-T1', '2026-12-08T12:00:00.000Z')], [advance])];
    expect(moneyLines(pages, true).map((l) => l.id)).toEqual(['A-T1']);
    expect(moneyLines(pages, false).map((l) => l.id)).toEqual(['A-T1', 'R1001-payment']);
  });

  it('marks an advance given back as a refund with its reason', () => {
    const [line] = moneyLines([page([], [{ ...advance, kind: 'refund', amount: 300 }])], false);
    expect(line).toMatchObject({ kind: 'refund', reason: 'advance', status: 'done', amount: 300 });
  });
});
