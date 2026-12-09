import { useCallback } from 'react';
import type {
  HistoryAdvance,
  HistoryTransaction,
  PaymentHistoryQuery,
  PaymentHistoryResponse,
} from '@/api/contracts';
import { api } from '@/api/endpoints';
import { useAdminToken } from '@/hooks/useAdminSession';
import type { LedgerLine } from '@/lib/adminPayments';
import type { WaiveReason } from '@/types/order';

/** A transaction from the server's money list, as the rows show it (the order's number, guest…). */
export const toLine = (tx: HistoryTransaction): LedgerLine => ({
  id: tx.id,
  kind: tx.kind,
  amount: tx.amount,
  channel: tx.channel,
  method: tx.method,
  at: tx.at,
  ...(tx.by ? { by: tx.by } : {}),
  ...(tx.transactionRef ? { transactionRef: tx.transactionRef } : {}),
  ...(tx.tip ? { tip: tx.tip } : {}),
  ...(tx.waived ? { waived: tx.waived } : {}),
  ...(tx.waiveReason ? { waiveReason: tx.waiveReason as WaiveReason } : {}),
  ...(tx.reason ? { reason: tx.reason as LedgerLine['reason'] } : {}),
  ...(tx.note ? { note: tx.note } : {}),
  ...(tx.status ? { status: tx.status } : {}),
  ...(tx.items ? { items: tx.items } : {}),
  ...(tx.advance ? { advance: tx.advance } : {}),
  order: {
    id: tx.orderId,
    customerName: tx.customerName,
    mode: tx.mode,
    ...(tx.table !== undefined ? { table: tx.table } : {}),
  },
});

/** A booking's advance taken or given back, as a row (its booking in place of an order). */
export const advanceLine = (a: HistoryAdvance): LedgerLine => ({
  id: `${a.booking}-${a.kind}`,
  kind: a.kind,
  amount: a.amount,
  channel: 'inPerson',
  method: a.method,
  at: a.at,
  ...(a.by ? { by: a.by } : {}),
  ...(a.kind === 'refund' ? { reason: 'advance' as const, status: 'done' as const } : {}),
  bookingAdvance: true,
  order: { id: a.booking, customerName: a.guestName, mode: 'dineIn', table: a.table },
});

/**
 * The pages' payments and refunds with the days' advances among them, newest first. With more
 * pages to load, only the advances as recent as the last row loaded (the rest come with them).
 */
export function moneyLines(pages: readonly PaymentHistoryResponse[], more: boolean): LedgerLine[] {
  const lines = pages.flatMap((p) => p.transactions).map(toLine);
  const oldest = lines.at(-1)?.at;
  const advances = (pages[0]?.advances ?? [])
    .map(advanceLine)
    .filter((a) => !more || (oldest !== undefined && a.at >= oldest));
  return [...lines, ...advances].sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Every payment and refund matching a query, a thousand at a time (for the Excel file and the
 * day report). Throws when the server can't be reached; nothing without a sign-in.
 */
export function useAllPayments() {
  const token = useAdminToken();
  return useCallback(
    async (
      branchId: string,
      query: Omit<PaymentHistoryQuery, 'cursor' | 'limit'>,
    ): Promise<LedgerLine[]> => {
      if (!token) return [];
      const all: HistoryTransaction[] = [];
      let advances: HistoryAdvance[] = [];
      let cursor: string | undefined;
      do {
        const page = await api.paymentHistory(token, branchId, {
          ...query,
          limit: 1000,
          ...(cursor ? { cursor } : {}),
        });
        all.push(...page.transactions);
        advances = page.advances ?? advances;
        cursor = page.next;
      } while (cursor);
      return [...all.map(toLine), ...advances.map(advanceLine)].sort((a, b) =>
        b.at.localeCompare(a.at),
      );
    },
    [token],
  );
}
