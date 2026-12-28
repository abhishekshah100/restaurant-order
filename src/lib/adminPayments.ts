import { REFUND_REASONS as REFUND_REASON_CODES } from '@/config/masters';
import type { Price } from '@/types/menu';
import type { Order, PaymentTransaction, RefundReason, WaiveReason } from '@/types/order';
import type { BillRequest } from '@/types/service';
import { dueOn } from './adminOrders';
import { paidAmount } from './lifecycle';

/*
 * The Payments page's logic, pure: every payment and refund on today's orders (the ledger), the
 * day's money at a glance and by method, what's still to collect (by table, bill requests
 * first), the views and filters, and the arithmetic of collecting (split, tip, change) and
 * refunding. The mock server uses the same ledger and refund rules.
 */

/* ---------- The ledger ---------- */

/**
 * A refund's state, as the payment rows word it: online and on its way, to
 * hand back in person (ADR-107), or done.
 */
export const refundState = (e: Pick<PaymentTransaction, 'status' | 'channel'>) =>
  e.status !== 'started'
    ? 'refundDone'
    : e.channel === 'inPerson'
      ? 'refundToHand'
      : 'refundStarted';

/**
 * The ways a refund can go back (ADR-106): `online` when the order was paid online, then cash and
 * the branch's other ways to pay in person. It starts on the way of the guest's latest payment
 * (a booking's advance aside), cash when that way isn't offered.
 */
export function refundWays(
  order: Order,
  atTable: readonly string[],
): { ways: string[]; start: string } {
  const payments = ledgerOf(order).filter(
    (e) => e.kind === 'payment' && e.amount > 0 && e.method !== 'deposit',
  );
  const inPerson = ['cash', ...atTable.filter((m) => m !== 'cash')];
  const ways = payments.some((e) => e.channel === 'online') ? ['online', ...inPerson] : inPerson;
  const last = payments.at(-1);
  const start =
    last?.channel === 'online'
      ? 'online'
      : last && ways.includes(last.method)
        ? last.method
        : 'cash';
  return { ways, start };
}

/**
 * An order's payments and refunds, oldest first: as the server recorded them, or (on orders
 * from before they were recorded) worked out from the payment summary, at the order's time.
 */
export function ledgerOf(order: Order): PaymentTransaction[] {
  const { payment } = order;
  if (payment.transactions) return payment.transactions;
  const refunded = payment.refundAmount ?? 0;
  const paid =
    payment.status === 'paid'
      ? order.total + refunded
      : payment.status === 'unpaid'
        ? (payment.paid ?? 0)
        : refunded;
  const channel = payment.method === 'online' ? 'online' : 'inPerson';
  const base = { channel, method: payment.method, at: order.placedAt } as const;
  const entries: PaymentTransaction[] = [];
  if (paid > 0) {
    entries.push({
      ...base,
      id: `${order.id}-paid`,
      kind: 'payment',
      amount: paid,
      transactionRef: payment.transactionRef,
    });
  }
  if (refunded > 0) {
    entries.push({
      ...base,
      id: `${order.id}-refund`,
      kind: 'refund',
      amount: refunded,
      reason: order.status === 'cancelled' ? 'cancelled' : 'changed',
      status: payment.status === 'refund-started' ? 'started' : 'done',
    });
  }
  return entries;
}

const sum = (entries: readonly PaymentTransaction[], kind: PaymentTransaction['kind']) =>
  entries.filter((e) => e.kind === kind).reduce((total, e) => total + e.amount, 0);

/**
 * What staff can still give back on an order: paid and not refunded yet. Nothing on a cancelled
 * order (its refund is already under way) or one with nothing paid.
 */
export function refundable(order: Order): Price {
  if (order.status === 'cancelled') return 0;
  // Before transactions were recorded, a refund only ever went with cancelling or a change
  // (already taken off what's paid).
  const { transactions } = order.payment;
  const net = transactions
    ? sum(transactions, 'payment') - sum(transactions, 'refund')
    : paidAmount(order);
  return Math.max(0, net);
}

/** Why staff leave part of a bill, in the order they're offered. */
export const WAIVE_REASONS: readonly WaiveReason[] = ['noChange', 'regular', 'complaint', 'other'];

/** The longest note a refund takes. */
export const MAX_REFUND_NOTE = 200;

/** Why staff refund, in the order they're offered. */
export const REFUND_REASONS: readonly RefundReason[] = REFUND_REASON_CODES;

/** A payment or refund with just what's shown of its order (Payments › History reads these). */
export type LedgerLine = Omit<PaymentTransaction, 'reason'> & {
  order: Pick<Order, 'id' | 'customerName' | 'mode' | 'table'>;
  reason?: PaymentTransaction['reason'] | 'advance';
  /** Paid from a booking's advance (method `deposit`): the booking, and how its advance was paid. */
  advance?: { booking?: string; method?: string };
  /** A booking's advance taken or given back: `order` is the booking ("R1001"), nothing to open. */
  bookingAdvance?: true;
};

/* ---------- The day's money ---------- */

interface MethodTotal {
  /** The method's id ("cash", "upi", "online"…). */
  method: string;
  channel: PaymentTransaction['channel'];
  /** Payments taken this way (refunds not taken off). */
  count: number;
  amount: Price;
  refunds: Price;
  tips: Price;
}

/**
 * The day's money as the pages show it (the server adds it up, each payment on the day it was
 * taken): after refunds, online and in person, tips, refunds, what was left off bills, by method,
 * and the cash taken.
 */
export interface DaySummary {
  /** Collected less refunds. */
  net: Price;
  online: Price;
  inPerson: Price;
  tips: Price;
  refunds: Price;
  /** Left off bills when staff took the rest (not money received). */
  waived: Price;
  /** By method, the most taken first. */
  byMethod: MethodTotal[];
  /** Cash taken (with tips) less cash given back. */
  cashInDrawer: Price;
  /** Someone counting the open drawer blind: the money above leaves cash out (backend ADR-121). */
  cashHidden?: boolean;
}

/* ---------- To collect ---------- */

/** Something with money still due: a table's open bill (dine-in), or one takeaway or delivery order. */
export type DueGroup =
  | {
      kind: 'table';
      key: string;
      table: number;
      orders: Order[];
      due: Price;
      /** Paid so far on those orders (part paid). */
      paid: Price;
      /** ISO: the oldest order's time. */
      since: string;
      request?: BillRequest;
    }
  | { kind: 'order'; key: string; order: Order; due: Price; paid: Price; since: string };

/**
 * What's still to collect: each order with something due is a bill of its own (a New order at a
 * table is a separate bill; Add round goes on the same order's), a dine-in one shown with its
 * table. Bills whose guests asked for the bill come first (asked longest ago first); the rest
 * oldest first. A guest's request goes on the orders of their own session, else on every order
 * at the table. A dine-in order `onTableBill` turns down (one left unpaid days ago) has no table
 * badge, so it isn't taken for whoever sits there now.
 */
export function dueGroups(
  orders: readonly Order[],
  billRequests: readonly BillRequest[] = [],
  onTableBill: (order: Order) => boolean = () => true,
): DueGroup[] {
  const due = orders.filter((o) => dueOn(o) > 0);
  const requests = [...billRequests].sort(
    (a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt),
  );
  const atTable = (order: Order) => order.mode === 'dineIn' && order.table !== undefined;
  // A request made from a guest's own session belongs to that session's orders.
  const ownOrders = (r: BillRequest) =>
    due.some((o) => atTable(o) && o.table === r.table && o.sessionId === r.sessionId);
  const groups = due.map((order): DueGroup => {
    const money = { due: dueOn(order), paid: paidAmount(order), since: order.placedAt };
    if (order.table === undefined || !atTable(order) || !onTableBill(order)) {
      return { kind: 'order', key: `order-${order.id}`, order, ...money };
    }
    const atThisTable = requests.filter((r) => r.table === order.table);
    const request =
      atThisTable.find((r) => r.sessionId === order.sessionId) ??
      atThisTable.find((r) => !ownOrders(r));
    return {
      kind: 'table',
      key: `table-${order.table}-${order.id}`,
      table: order.table,
      orders: [order],
      ...money,
      ...(request ? { request } : {}),
    };
  });
  const asked = (g: DueGroup) => (g.kind === 'table' && g.request ? g.request.requestedAt : null);
  return groups.sort((a, b) => {
    const ra = asked(a);
    const rb = asked(b);
    if (ra && rb) return Date.parse(ra) - Date.parse(rb);
    if (ra || rb) return ra ? -1 : 1;
    return Date.parse(a.since) - Date.parse(b.since);
  });
}

/** The bills to collect in the three groups staff work through, with what's due in all. */
export interface DueSections {
  /** Tables whose guests asked for the bill: first, whatever their age. */
  asked: DueGroup[];
  /** Opened today. */
  today: DueGroup[];
  /** Still unpaid from an earlier day: to chase up. */
  earlier: DueGroup[];
  total: Price;
  earlierTotal: Price;
}

/**
 * Splits the bills to collect (in `dueGroups` order) into asked for the bill, today's and those
 * from earlier days (`isEarlier` takes a bill's oldest order time). The totals are over every
 * bill, so To collect matches the list below it.
 */
export function dueSections(
  groups: readonly DueGroup[],
  isEarlier: (since: string) => boolean,
): DueSections {
  const sections: DueSections = { asked: [], today: [], earlier: [], total: 0, earlierTotal: 0 };
  for (const group of groups) {
    sections.total += group.due;
    if (group.kind === 'table' && group.request) sections.asked.push(group);
    else if (isEarlier(group.since)) {
      sections.earlier.push(group);
      sections.earlierTotal += group.due;
    } else sections.today.push(group);
  }
  return sections;
}

/* ---------- Views and filters ---------- */

export type PaymentsView = 'collect' | 'transactions' | 'refunds';

export const PAYMENTS_VIEWS: readonly PaymentsView[] = ['collect', 'transactions', 'refunds'];

/** The view named in the address (?view=), else To collect. */
export const parsePaymentsView = (value: string | null): PaymentsView =>
  PAYMENTS_VIEWS.find((v) => v === value) ?? 'collect';

export type ChannelFilter = 'all' | PaymentTransaction['channel'];

export interface EntryFilters {
  /** A method id, or all. */
  method: string;
  channel: ChannelFilter;
  query: string;
}

/** The order number, guest, table ("12"), method's reference or who took it. */
function entryMatches(entry: LedgerLine, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const { order } = entry;
  return (
    order.id.toLowerCase().includes(q) ||
    order.customerName.toLowerCase().includes(q) ||
    (order.table !== undefined && String(order.table) === q) ||
    (entry.transactionRef?.toLowerCase().includes(q) ?? false) ||
    (entry.by?.toLowerCase().includes(q) ?? false)
  );
}

export const filterEntries = <T extends LedgerLine>(
  entries: readonly T[],
  { method, channel, query }: EntryFilters,
): T[] =>
  entries.filter(
    (e) =>
      (method === 'all' || e.method === method) &&
      (channel === 'all' || e.channel === channel) &&
      entryMatches(e, query),
  );

/** Groups to collect matching a search: the order number, a guest's name, or the table. */
export function filterGroups(groups: readonly DueGroup[], query: string): DueGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...groups];
  const matches = (o: Order) =>
    o.id.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q);
  // A dine-in bill of its own (left from days ago) is found by its table too.
  return groups.filter((g) =>
    g.kind === 'table'
      ? String(g.table) === q || g.orders.some(matches)
      : matches(g.order) || (g.order.table !== undefined && String(g.order.table) === q),
  );
}

/* ---------- Collecting ---------- */

/**
 * A bill split evenly `ways` ways, in the currency's smallest unit: every share the same, the
 * last taking what doesn't divide (so they add up to the bill exactly).
 */
export function splitShares(due: Price, ways: number, minorUnit: number): Price[] {
  const total = Math.round(due * minorUnit);
  const n = Math.max(1, Math.floor(ways));
  const share = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) =>
    i === n - 1 ? (total - share * (n - 1)) / minorUnit : share / minorUnit,
  );
}

/** A tip of `percent` of the amount, to the currency's smallest unit. */
export const tipFor = (amount: Price, percent: number, minorUnit: number): Price =>
  Math.round((amount * percent * minorUnit) / 100) / minorUnit;

/** Cash handed over less what's owed (with the tip): the change to give, or null if short. */
export function changeDue(received: Price, owed: Price, minorUnit: number): Price | null {
  const change = Math.round((received - owed) * minorUnit) / minorUnit;
  return change < 0 ? null : change;
}
