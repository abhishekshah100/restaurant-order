import { CANCELLATION_REASONS } from '@/config/masters';
import type { CancelReason } from '@/types/admin';
import type { OrderMode } from '@/types/branch';
import type { Price } from '@/types/menu';
import type { Order, OrderRound } from '@/types/order';
import { amountDue } from './lifecycle';
import { isFinished } from './orders';

/*
 * The Orders page's logic, pure: the status views (with the one in the address), the mode
 * filter, search, today's totals and the one action each order needs next.
 */

export type OrderView = 'active' | 'ready' | 'unpaid' | 'completed' | 'cancelled' | 'all';

export const ORDER_VIEWS: readonly OrderView[] = [
  'active',
  'ready',
  'unpaid',
  'completed',
  'cancelled',
  'all',
];

/** The view named in the address (?view=), else Active. */
export const parseView = (value: string | null): OrderView =>
  ORDER_VIEWS.find((view) => view === value) ?? 'active';

export type ModeFilter = 'all' | OrderMode;

export const MODE_FILTERS: readonly ModeFilter[] = ['all', 'dineIn', 'takeaway', 'delivery'];

const isCancelled = (order: Order) => order.status === 'cancelled';

/** Still to pay on an order that isn't cancelled. */
export const dueOn = (order: Order): Price => (isCancelled(order) ? 0 : amountDue(order));

/**
 * A bill discounted to nothing and never paid (API ADR-104): settled, yet its discounts can
 * still come off (the bill is then due again).
 */
export const isFreeBill = (order: Order) =>
  !isCancelled(order) &&
  order.total === 0 &&
  order.payment.status === 'paid' &&
  !(order.payment.transactions ?? []).some((e) => e.kind === 'payment');

function inView(order: Order, view: OrderView): boolean {
  switch (view) {
    case 'active':
      return !isFinished(order);
    case 'ready':
      return order.status === 'ready';
    case 'unpaid':
      return dueOn(order) > 0;
    case 'completed':
      return isFinished(order) && !isCancelled(order);
    case 'cancelled':
      return isCancelled(order);
    case 'all':
      return true;
  }
}

const inMode = (order: Order, mode: ModeFilter) => mode === 'all' || order.mode === mode;

/** The order number ("A105" or "105"), the guest's name or the table number. */
function matchesQuery(order: Order, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    order.id.toLowerCase().includes(q) ||
    order.customerName.toLowerCase().includes(q) ||
    (order.table !== undefined && String(order.table) === q)
  );
}

export interface OrderFilters {
  view: OrderView;
  mode: ModeFilter;
  query: string;
}

/** The orders to list, in the order given (newest first). */
export const filterOrders = (orders: readonly Order[], { view, mode, query }: OrderFilters) =>
  orders.filter((o) => inView(o, view) && inMode(o, mode) && matchesQuery(o, query));

/** Orders in each view, within the mode filter and search. */
export function viewCounts(
  orders: readonly Order[],
  filters: Omit<OrderFilters, 'view'>,
): Record<OrderView, number> {
  const scoped = orders.filter((o) => inMode(o, filters.mode) && matchesQuery(o, filters.query));
  return Object.fromEntries(
    ORDER_VIEWS.map((view) => [view, scoped.filter((o) => inView(o, view)).length]),
  ) as Record<OrderView, number>;
}

/** Orders of each mode in the current view (and search). */
export function modeCounts(
  orders: readonly Order[],
  filters: Omit<OrderFilters, 'mode'>,
): Record<ModeFilter, number> {
  const scoped = orders.filter((o) => inView(o, filters.view) && matchesQuery(o, filters.query));
  return Object.fromEntries(
    MODE_FILTERS.map((mode) => [mode, scoped.filter((o) => inMode(o, mode)).length]),
  ) as Record<ModeFilter, number>;
}

/** Today at a glance: orders (not cancelled), their sales, and what's still to collect. */
export function todayTotals(orders: readonly Order[]) {
  const live = orders.filter((o) => !isCancelled(o));
  return {
    count: live.length,
    sales: live.reduce((sum, o) => sum + o.total, 0),
    toCollect: live.reduce((sum, o) => sum + dueOn(o), 0),
  };
}

/** The one thing an order needs from staff now, if anything. */
export type OrderAction = 'serve' | 'handOver' | 'collect';

/** A running order's rounds that went to the kitchen and weren't taken back, oldest first. */
export const liveRounds = (order: Order): OrderRound[] =>
  (order.rounds ?? []).filter((r) => r.status !== 'cancelled');

/**
 * On an order of more than one round, the round to serve now: the oldest the kitchen has ready
 * (while a later one may still be cooking). None on an order of one round.
 */
export function readyRoundOf(order: Order): number | undefined {
  const rounds = liveRounds(order);
  if (rounds.length < 2) return undefined;
  return rounds.find((r) => r.status === 'ready')?.number;
}

/**
 * Every round of the order the kitchen has ready to serve, by number (an order without rounds
 * that's ready: one, unnumbered). Mark served serves each.
 */
export function readyRounds(order: Order): (number | undefined)[] {
  const rounds = liveRounds(order);
  if (rounds.length === 0) return order.status === 'ready' ? [undefined] : [];
  return rounds.filter((r) => r.status === 'ready').map((r) => r.number);
}

/**
 * A takeaway staff can hand over now: once the kitchen has it ready, a counter sale at any time
 * (the customer is standing there, and a counter may have no kitchen screen; API ADR-132).
 */
export const canHandOver = (order: Order): boolean =>
  order.mode === 'takeaway' &&
  (order.status === 'ready' || (order.counter === true && !isFinished(order)));

export function nextAction(order: Order): OrderAction | null {
  // A counter sale saved unpaid: the money first.
  if (order.counter && canHandOver(order)) return dueOn(order) > 0 ? 'collect' : 'handOver';
  if (order.status === 'ready') return order.mode === 'takeaway' ? 'handOver' : 'serve';
  // An earlier round ready while a later one cooks: serve that round.
  if (readyRoundOf(order) !== undefined) return 'serve';
  if (isFinished(order) && dueOn(order) > 0) return 'collect';
  return null;
}

/** Why the restaurant may cancel an order, in the order staff are offered them. */
export const CANCEL_REASONS: readonly CancelReason[] = CANCELLATION_REASONS;

/**
 * Whether staff can still change or cancel this round: an order not cancelled (a table's, or a
 * takeaway or delivery such as a phone order), the kitchen hasn't started the round (New), and
 * the order isn't paid (it still owes money). The server checks it too (a round paid online as
 * it was sent can't be either).
 */
export const roundOpenForStaff = (order: Order, round: Pick<OrderRound, 'status'>): boolean =>
  order.status !== 'cancelled' && round.status === 'received' && dueOn(order) > 0;

/** A round staff may still change: open for staff, and not marked made (that one only cancels). */
export const roundChangeable = (
  order: Order,
  round: Pick<OrderRound, 'status' | 'madeAt'>,
): boolean => roundOpenForStaff(order, round) && round.madeAt === undefined;

/**
 * The round a waiter can still change: the latest one not cancelled, while it's open for staff
 * and not marked made (roundChangeable). An order without rounds is one round.
 */
export function editableRound(
  order: Order,
): Pick<OrderRound, 'number' | 'items' | 'kitchenNote'> | null {
  const rounds = order.rounds ?? [
    { number: 1, status: order.status, items: order.items, kitchenNote: order.kitchenNote },
  ];
  const latest = rounds.filter((r) => r.status !== 'cancelled').at(-1);
  return latest && roundChangeable(order, latest) ? latest : null;
}
