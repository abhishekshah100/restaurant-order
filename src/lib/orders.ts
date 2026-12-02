import { ORDER_FLOWS } from '@/config/masters';
import type { Branch, OrderMode } from '@/types/branch';
import type {
  ItemStatus,
  Order,
  OrderCharges,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '@/types/order';
import type { Clock } from './clock';
import type { MenuCatalog } from './menu';
import { calculateBill, type Bill, type BillRules } from './pricing';
import { fromOrderDiscounts } from './promotions';

/* ---------- Order pages ---------- */

const ORDER_PAGES = {
  details: '/order/',
  track: '/order/track/',
  confirmed: '/order/confirmed/',
} as const;

export type OrderPage = keyof typeof ORDER_PAGES;

/**
 * The URL of one of an order's pages. The id travels in the query string (`/order/track/?id=A105`),
 * so the statically exported pages open any id the API returns, not only ids known at build time.
 */
export const orderPath = (id: string, page: OrderPage = 'details') =>
  `${ORDER_PAGES[page]}?id=${encodeURIComponent(id)}`;

/* ---------- Order lists ---------- */

/**
 * Whether the current guest session placed the order: the basis of "Just my orders" and
 * separate bills at a shared table. Only orders stamped with this session count — orders
 * from other guests, earlier visits or the drawn history (no session) belong to the table.
 */
export const isOwnOrder = (order: Pick<Order, 'sessionId'>, sessionId: string | undefined) =>
  Boolean(sessionId) && order.sessionId === sessionId;

/** Placed on the same branch day as `now` (in the branch's time zone). */
export const isToday = (iso: string, now: Date, clock: Clock) => clock.isSameDay(iso, now);

/** "12 Sep 2026, 8:18 PM", today's orders too (branch time). */
export const formatPlaced = (iso: string, clock: Clock): string => clock.dateTime(iso);

/** Splits orders into this visit (today) and earlier visits, keeping their order. */
export function groupByVisit(orders: readonly Order[], now: Date, clock: Clock) {
  return {
    today: orders.filter((o) => isToday(o.placedAt, now, clock)),
    earlier: orders.filter((o) => !isToday(o.placedAt, now, clock)),
  };
}

/** What the guest has spent: every order except cancelled ones. */
export const spentTotal = (orders: readonly Order[]) =>
  orders.reduce((sum, o) => (o.status === 'cancelled' ? sum : sum + o.total), 0);

/* ---------- Display helpers ---------- */

/** Content key (orders › payment) of an order's payment status. */
export type PaymentLabel =
  | 'paidOnline'
  | 'paidAtCounter'
  | 'paidAtPickup'
  | 'paidOnDelivery'
  | 'paymentPending'
  | 'payAtCounter'
  | 'payAtPickup'
  | 'cashOnDelivery'
  | 'refunded'
  | 'refundStarted';

const PAYMENT_LABEL: Record<PaymentStatus, Record<PaymentMethod, PaymentLabel>> = {
  paid: {
    online: 'paidOnline',
    counter: 'paidAtCounter',
    pickup: 'paidAtPickup',
    cod: 'paidOnDelivery',
  },
  unpaid: {
    online: 'paymentPending',
    counter: 'payAtCounter',
    pickup: 'payAtPickup',
    cod: 'cashOnDelivery',
  },
  refunded: { online: 'refunded', counter: 'refunded', pickup: 'refunded', cod: 'refunded' },
  'refund-started': {
    online: 'refundStarted',
    counter: 'refundStarted',
    pickup: 'refundStarted',
    cod: 'refundStarted',
  },
};

/** Key of "Paid online", "Pay at counter", "Cash on delivery", "Refunded"… */
export const paymentLabel = ({ payment }: Pick<Order, 'payment'>): PaymentLabel =>
  PAYMENT_LABEL[payment.status][payment.method];

/** Key of how an order is still to be paid, by method: "Pay at counter", "Pay on collection", "Cash on delivery". */
export const unpaidLabel = (method: PaymentMethod): PaymentLabel => PAYMENT_LABEL.unpaid[method];

/** True while the guest still owes money for the order (paid in person later). */
export const isUnpaid = ({ payment }: Pick<Order, 'payment'>) => payment.status === 'unpaid';

/** Payment as a status on the tracking timeline: key of "Paid online", "Paying at the counter"… */
export const paymentProgress = (order: Pick<Order, 'payment'>): PaymentLabel | 'payingAtCounter' =>
  isUnpaid(order) && order.payment.method === 'counter' ? 'payingAtCounter' : paymentLabel(order);

/** Content key (orders › totals) of the total line: what's still to pay, and where, or what was paid. */
export function totalLabel({
  payment,
}: Pick<Order, 'payment'>):
  'totalPaid' | 'toPayAtCounter' | 'toPayAtPickup' | 'toPayOnDelivery' | 'total' {
  if (payment.status === 'paid') return 'totalPaid';
  if (payment.status !== 'unpaid') return 'total';
  if (payment.method === 'counter') return 'toPayAtCounter';
  if (payment.method === 'pickup') return 'toPayAtPickup';
  if (payment.method === 'cod') return 'toPayOnDelivery';
  return 'total';
}

/** A bill's charges, to keep on the order it priced (the mock does as the server does). */
export const orderCharges = (bill: Bill): OrderCharges => ({
  lines: bill.lines,
  roundOffMinor: bill.roundOffMinor,
  showRoundOff: bill.showRoundOff,
});

/**
 * The bill for an order: its line prices, its delivery fee and the discounts the server recorded
 * on it, with the charges it was priced with, so later changes to the branch's taxes never alter
 * it. Older orders without saved charges are worked out from the branch's tax rules now.
 */
export function orderBill(
  order: Pick<Order, 'items' | 'delivery' | 'discounts' | 'taxCharged' | 'charges'>,
  rules: BillRules & Pick<Branch, 'modes'>,
): Bill {
  const bill = calculateBill(
    order.items,
    // Billed without tax stays so, whatever the branch charges now.
    order.taxCharged === false ? { ...rules, tax: { ...rules.tax, lines: [] } } : rules,
    order.delivery
      ? { fee: order.delivery.fee, taxable: rules.modes.delivery.feeTaxable }
      : undefined,
    fromOrderDiscounts(order.discounts, rules.currency.minorUnit),
  );
  const { charges } = order;
  if (!charges) return bill;
  const grossMinor = charges.lines.reduce(
    (sum, l) => sum + l.amountMinor,
    bill.itemTotalMinor - bill.discountMinor + (bill.deliveryFeeMinor ?? 0),
  );
  const totalMinor = grossMinor + charges.roundOffMinor;
  return {
    ...bill,
    lines: charges.lines,
    serviceCharged: charges.lines.some((l) => l.id === 'serviceCharge'),
    roundOffMinor: charges.roundOffMinor,
    showRoundOff: charges.showRoundOff,
    totalMinor,
    total: totalMinor / rules.currency.minorUnit,
  };
}

/** "1 × Paneer Tikka (Full)" — the size is named only when it isn't the default one. */
export function itemLabel(item: OrderItem, menu: MenuCatalog): string {
  const defaultVariant = menu.getDish(item.dishSlug)?.variants?.[0]?.name.split(' · ')[0];
  const variant = item.variant && item.variant !== defaultVariant ? ` (${item.variant})` : '';
  return `${item.quantity} × ${item.name}${variant}`;
}

/** An item's own status, or one implied by the order's when the kitchen hasn't set it. */
export function itemStatus(item: OrderItem, order: Pick<Order, 'status'>): ItemStatus {
  if (item.status) return item.status;
  switch (order.status) {
    case 'received':
    case 'cancelled':
      return 'queued';
    // Collected or on its way: the kitchen's part is done.
    case 'pickedUp':
    case 'outForDelivery':
    case 'delivered':
      return 'ready';
    default:
      return order.status;
  }
}

/** The order-status colour an item status is drawn in ("In queue" uses the neutral pill). */
export const itemPillStatus = (status: ItemStatus): OrderStatus =>
  status === 'queued' ? 'received' : status;

/* ---------- Live tracking ---------- */

/** The progress steps of each mode, left to right; the last one finishes the order. */
/** How far along each step is (handed over in any way is as far as it goes). */
const PROGRESS: Record<OrderStatus, number> = {
  received: 0,
  preparing: 1,
  ready: 2,
  outForDelivery: 3,
  served: 4,
  pickedUp: 4,
  delivered: 4,
  cancelled: 5,
};

/**
 * The round an order's status follows (the backend's orders.mapper › roundBehind): the one
 * furthest behind, the latest of equals. So an order is served only once every round is.
 */
export const roundBehind = <T extends { status: OrderStatus }>(rounds: readonly T[]) =>
  rounds.reduce<T | undefined>(
    (behind, r) => (!behind || PROGRESS[r.status] <= PROGRESS[behind.status] ? r : behind),
    undefined,
  );

export const TRACK_STEPS = ORDER_FLOWS satisfies Record<OrderMode, readonly OrderStatus[]>;

export type TrackStep = (typeof TRACK_STEPS)[OrderMode][number];

/** How often a live order (and lists with one) is re-read from the server. */
export const TRACK_REFRESH_MS = 30_000;

/** Content key (orders › steps) of a step's name: takeaway's "ready" reads "Ready for pickup". */
export const stepKey = (mode: OrderMode, step: TrackStep): TrackStep | 'readyForPickup' =>
  mode === 'takeaway' && step === 'ready' ? 'readyForPickup' : step;

/** The step that completes an order of this mode: served, picked up or delivered. */
export const finalStep = (mode: OrderMode): TrackStep => TRACK_STEPS[mode][3];

/** Served, picked up, delivered and cancelled orders don't change any more. */
export const isFinished = ({ status, mode }: Pick<Order, 'status' | 'mode'>) =>
  status === 'cancelled' || status === finalStep(mode);

export interface TrackStepView {
  step: TrackStep;
  /** `next`: the step the kitchen starts next, while the order is only received. */
  state: 'done' | 'current' | 'next' | 'upcoming';
  /** Display time it happened, e.g. "7:46 PM". */
  time?: string;
  note?: string;
}

/**
 * The four progress steps of an active or finished order, for its mode. "Received" is a
 * milestone, not work in progress: once received it's done, and Preparing is shown as up next.
 */
export function trackSteps(order: Pick<Order, 'status' | 'timeline' | 'mode'>): TrackStepView[] {
  const steps: readonly TrackStep[] = TRACK_STEPS[order.mode];
  const current = steps.indexOf(order.status as TrackStep);
  const finished = order.status === finalStep(order.mode);
  return steps.map((step, i) => {
    const event = order.timeline.find((e) => e.status === step);
    let state: TrackStepView['state'] = 'upcoming';
    if (i < current || finished || step === 'received') state = 'done';
    else if (i === current) state = 'current';
    else if (order.status === 'received' && step === 'preparing') state = 'next';
    return { step, state, time: event?.time, note: event?.note };
  });
}
