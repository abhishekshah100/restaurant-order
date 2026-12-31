import { createClock } from '@/lib/clock';
import { CANCEL_REASONS } from '@/lib/adminOrders';
import {
  MAX_REFUND_NOTE,
  REFUND_REASONS,
  WAIVE_REASONS,
  refundWays,
  refundable,
} from '@/lib/adminPayments';
import { isFinished, isToday } from '@/lib/orders';
import { refundLineKey, refundNeedsItems, refundableLines, valueOfPicks } from '@/lib/refundItems';
import { billedLines, keepOrderedPrices } from '@/lib/keptPrices';
import { amountDue, paidAmount } from '@/lib/lifecycle';
import { calculateBill } from '@/lib/pricing';
import { discountsFor, findPromo } from '@/lib/promotions';
import type { AdminOrders } from '@/types/admin';
import type { Branch } from '@/types/branch';
import type { Price } from '@/types/menu';
import type { Order, OrderRound, WaiveReason } from '@/types/order';
import type { OrderChangeResponse, TablePaymentResponse } from '../../contracts';
import { fail, isObject, objectBody, ok, type Handler, type MockContext } from '../context';
import { demoOrders, isDemoFloorOn, isDemoId } from '../demoFloor';
import { liveOrder } from '../kitchen';
import { assertTableInService } from '../tableService';
import { buildOrder, changeableUntil, nextOrderId, toOrderItems } from '../orderBuilder';
import {
  cancelledPayment,
  roundsOf,
  settlePayment,
  withRefund,
  withRounds,
  withTransaction,
} from '../tab';
import { closeBillRequests, floorActivity } from './adminService';
import { adminBranch, signedInAccount } from './adminSessions';
import { kitchenNoteOf } from './orderChanges';
import { assertMoreOrderable, offerLines } from './orderPricing';
import { branchOrders, madeBefore, placedOrders, rememberMade } from './orders';

/*
 * The staff's order endpoints: today's orders at a branch (GET /admin/branches/:branchId/orders);
 * orders a waiter takes at the table for guests who don't order on their phone — a new order at
 * a table (POST …/tables/:table/orders) and more items on an open dine-in order (POST
 * …/orders/:id/rounds), priced like a guest's, paid at the counter and noted "Taken by <name>";
 * collecting an order's payment in person, all of it or a share, with any tip (POST …/orders/:id/
 * payment); refunding part or all of what was paid (POST …/orders/:id/refund); and cancelling it
 * for the guest (POST …/orders/:id/cancel). Every payment and refund goes in the order's ledger
 * (`payment.transactions`) with who took or gave it.
 */

/** What both need: the waiter, the branch, its menu and promotions, the words, and now. */
async function staffContext(ctx: MockContext, headers: Record<string, string>, branchId: string) {
  const account = signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, branchId);
  const [menu, promotions, labels] = await Promise.all([
    ctx.seed.menu(branch.id),
    ctx.seed.promotions(branch.id),
    ctx.seed.orderLabels(branch),
  ]);
  return { account, branch, menu, promotions, labels, now: new Date(ctx.now()) };
}

/** POST /admin/branches/:branchId/tables/:table/orders */
export const takeTableOrder: Handler = async (ctx, { params, body: raw, headers }) => {
  const staff = await staffContext(ctx, headers, params.branchId);
  const { account, branch, menu, labels, now } = staff;
  const body = objectBody(raw);
  const { customerName } = body;
  if (typeof customerName !== 'string' || !customerName.trim()) fail(400, 'invalid_request');
  const table = Number(params.table);
  const [layout, seedOrders] = await Promise.all([ctx.seed.floors(branch.id), ctx.seed.orders()]);
  if (!layout.floors.some((f) => f.tables.some((t) => t.number === table))) fail(404, 'not_found');
  await assertTableInService(ctx, branch.id, table);
  if (!branch.modes.dineIn.enabled) fail(409, 'mode_unavailable');

  // Everything below is synchronous, so concurrent requests can't interleave their writes.
  const lines = offerLines(body, branch, { ...staff, pricedAt: now });
  const discounts = discountsFor(lines, undefined, branch.currency.minorUnit);
  const stored = ctx.db.orders.read();
  const order = buildOrder(
    {
      id: nextOrderId([...stored, ...seedOrders.history]),
      lines,
      fulfilment: { mode: 'dineIn', table },
      bill: calculateBill(lines, branch, undefined, discounts),
      customerName: customerName.trim(),
      method: 'counter',
      kitchenNote: kitchenNoteOf(body),
      takenBy: account.name,
      now,
    },
    menu,
    labels,
    branch,
  );
  if (!order) fail(422, 'empty_order');
  ctx.db.orders.write([order, ...stored]);
  return ok(liveOrder(order, now.getTime(), branch), 201);
};

/**
 * The order at the branch, as stored. An order from the drawn history (or, in dev, the demo
 * floor) is saved the first time staff act on it, and from then on it's a real one.
 */
export async function storedOrder(ctx: MockContext, branch: Branch, id: string): Promise<Order> {
  const placed = (await placedOrders(ctx)).find((o) => o.id === id && o.branchId === branch.id);
  if (placed) return placed;
  const { history } = await branchOrders(ctx, branch);
  const demo =
    isDemoFloorOn() && isDemoId(id)
      ? demoOrders(branch, await ctx.seed.menu(branch.id), ctx.now())
      : [];
  const known = [...history, ...demo].find((o) => o.id === id);
  if (!known) fail(404, 'not_found');
  ctx.db.orders.write([known, ...ctx.db.orders.read()]);
  return known;
}

/** POST /admin/branches/:branchId/orders/:id/rounds */
export const addStaffRound: Handler = async (ctx, { params, body: raw, headers }) => {
  const staff = await staffContext(ctx, headers, params.branchId);
  const { account, branch, menu, promotions, labels, now } = staff;
  const body = objectBody(raw);
  const order = await storedOrder(ctx, branch, params.id);
  const added = madeBefore(ctx, order.id, body.idempotencyKey);
  if (added !== undefined) {
    return ok({ ...liveOrder(order, now.getTime(), branch), alreadyAdded: added });
  }
  if (order.mode !== 'dineIn') fail(409, 'mode_unavailable');
  if (liveOrder(order, now.getTime(), branch).status === 'cancelled') fail(409, 'order_closed');
  // Paid in full: more goes on a new order, as the backend says (audit H3).
  if (amountDue(order) <= 0) fail(409, 'bill_paid');

  const items = toOrderItems(
    offerLines(body, branch, { ...staff, pricedAt: now }),
    menu,
    labels.lineLabels,
  );
  const rounds = roundsOf(order);
  const round: OrderRound = {
    number: Math.max(...rounds.map((r) => r.number)) + 1,
    placedAt: now.toISOString(),
    status: 'received',
    items,
    timeline: [
      {
        status: 'received',
        time: createClock(branch).dateTime(now),
        note: labels.takenBy(account.name),
      },
    ],
    kitchenNote: kitchenNoteOf(body) || undefined,
    changeableUntil: changeableUntil(now, branch),
  };
  const next = withRounds(
    order,
    [...rounds, round],
    branch,
    findPromo(promotions.codes, order.promoCode),
  );
  // It goes on the bill: what's been paid stays paid, the rest is due at the counter.
  const { payment } = settlePayment(order, paidAmount(order), next.total);
  const updated: Order = { ...next, payment };
  ctx.db.orders.write(ctx.db.orders.read().map((o) => (o.id === order.id ? updated : o)));
  rememberMade(ctx, order.id, body.idempotencyKey, round.number);
  return ok(liveOrder(updated, now.getTime(), branch), 201);
};

/** GET /admin/branches/:branchId/orders */
export const branchOrdersToday: Handler = async (ctx, { params, headers }) => {
  const branch = await adminBranch(ctx, headers, params.branchId);
  const { orders, now } = await floorActivity(ctx, branch);
  const clock = createClock(branch);
  const response: AdminOrders = {
    orders: orders
      .filter((o) => isToday(o.placedAt, new Date(now), clock))
      .sort((a, b) => b.placedAt.localeCompare(a.placedAt)),
    generatedAt: new Date(now).toISOString(),
  };
  return ok(response);
};

/** Saves the order and answers with it as read now. */
export function saveOrder(ctx: MockContext, branch: Branch, order: Order, now: Date) {
  ctx.db.orders.write(ctx.db.orders.read().map((o) => (o.id === order.id ? order : o)));
  return ok(liveOrder(order, now.getTime(), branch));
}

/** One of the branch's ways to pay staff in person (GET /branches › payments.atTable), or 400. */
function atTableMethod(branch: Branch, body: unknown) {
  const method = branch.payments.atTable.find((m) => isObject(body) && m === body.method);
  if (!method) fail(400, 'invalid_request');
  return method;
}

/** The order paid in full in person, `payment.detail` naming how ("Cash"). */
function paidInFull(order: Order, detail: string): Order {
  const { payment } = settlePayment(order, order.total, order.total);
  return { ...order, payment: { ...payment, status: 'paid', detail } };
}

/** An amount in the body (major units) rounded to the currency's smallest unit; 400 if not a number. */
function amountField(branch: Branch, body: unknown, key: string): Price | undefined {
  const value = isObject(body) ? body[key] : undefined;
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    fail(400, 'invalid_request');
  const { minorUnit } = branch.currency;
  return Math.round(value * minorUnit) / minorUnit;
}

/** Part of the bill left, and why (`waive`); 400 unless it's more than nothing with a reason. */
function waiverField(branch: Branch, body: unknown): Waived | undefined {
  const value = isObject(body) ? body.waive : undefined;
  if (value === undefined) return undefined;
  const amount = amountField(branch, value, 'amount');
  const reason = WAIVE_REASONS.find((r) => isObject(value) && r === value.reason);
  if (amount === undefined || amount <= 0 || !reason) fail(400, 'invalid_request');
  return { amount, reason };
}

interface Waived {
  amount: Price;
  reason: WaiveReason;
}

/**
 * The order with `amount` taken in person (all of what's due, or part of it for a split bill)
 * and recorded with the method, who took it and any tip.
 */
function takenInPerson(
  order: Order,
  taken: {
    amount: Price;
    method: string;
    detail: string;
    at: string;
    by: string;
    tip?: Price;
    /** Left off the bill: what's taken is then the rest, and the bill is settled. */
    waived?: Waived;
  },
): Order {
  const due = amountDue(order);
  const waived = taken.waived && taken.waived.amount > 0 ? taken.waived : undefined;
  const paid =
    taken.amount + (waived?.amount ?? 0) >= due
      ? paidInFull(order, taken.detail)
      : {
          ...order,
          payment: settlePayment(order, paidAmount(order) + taken.amount, order.total).payment,
        };
  return withTransaction(
    paid,
    {
      kind: 'payment',
      amount: Math.min(taken.amount, due),
      channel: 'inPerson',
      method: taken.method,
      at: taken.at,
      by: taken.by,
      ...(taken.tip ? { tip: taken.tip } : {}),
      ...(waived ? { waived: waived.amount, waiveReason: waived.reason } : {}),
    },
    order,
  );
}

/** POST /admin/branches/:branchId/orders/:id/payment */
export const collectPayment: Handler = async (ctx, { params, body, headers }) => {
  const account = signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, params.branchId);
  const method = atTableMethod(branch, body);
  const amount = amountField(branch, body, 'amount');
  const tip = amountField(branch, body, 'tip');
  const waived = waiverField(branch, body);
  const labels = await ctx.seed.orderLabels(branch);
  const order = await storedOrder(ctx, branch, params.id);
  const now = new Date(ctx.now());
  // Sent again (the first answer was lost): the payment already taken, as the server answers it.
  const entryId = isObject(body) ? body.entryId : undefined;
  const took = madeBefore(ctx, order.id, entryId);
  if (took !== undefined && amount !== undefined && took !== amount) {
    fail(409, 'entry_changed', { amount: took });
  }
  if (took !== undefined) return ok(liveOrder(order, now.getTime(), branch));
  if (liveOrder(order, now.getTime(), branch).status === 'cancelled') fail(409, 'order_closed');
  const due = amountDue(order);
  if (due <= 0) fail(409, 'nothing_to_pay');
  billUnchanged(branch, body, due);
  // Part left settles the bill: what's taken is all the rest.
  if (waived && waived.amount > due) fail(400, 'invalid_request');
  const rest = due - (waived?.amount ?? 0);
  // Otherwise a share of a split bill: more than nothing, and no more than what's due.
  if (amount !== undefined && (waived ? amount !== rest : amount <= 0 || amount > due)) {
    fail(400, 'invalid_request');
  }
  const taken = takenInPerson(order, {
    amount: amount ?? rest,
    waived,
    method,
    detail: labels.atTableName(method),
    at: now.toISOString(),
    by: account.name,
    tip,
  });
  const answer = saveOrder(ctx, branch, taken, now);
  rememberMade(ctx, order.id, entryId, amount ?? rest);
  await closeBillRequests(ctx, branch, order.table, account.name);
  return answer;
};

/**
 * GET /admin/branches/:branchId/orders/hand-backs: refunds still to hand back in person
 * (restaurant-backend › ADR-107), oldest first.
 */
export const handBacks: Handler = async (ctx, { params, headers }) => {
  const branch = await adminBranch(ctx, headers, params.branchId);
  const orders = (await placedOrders(ctx)).filter((o) => o.branchId === branch.id);
  const waiting = orders.flatMap((order) => {
    const ledger = order.payment.transactions ?? [];
    const paidWith = ledger.findLast(
      (t) => t.kind === 'payment' && t.channel === 'inPerson' && t.method !== 'deposit',
    )?.method;
    return ledger
      .filter((t) => t.kind === 'refund' && t.channel === 'inPerson' && t.status === 'started')
      .map((t) => ({
        order: order.id,
        seq: Number(t.id.slice(t.id.lastIndexOf('-T') + 2)),
        amount: t.amount,
        ...(t.reason ? { reason: t.reason } : {}),
        at: t.at,
        ...(t.by ? { by: t.by } : {}),
        mode: order.mode,
        ...(order.table !== undefined ? { table: order.table } : {}),
        ...(order.customerName ? { name: order.customerName } : {}),
        ...(paidWith ? { paidWith } : {}),
      }));
  });
  return ok({ handBacks: waiting.sort((a, b) => a.at.localeCompare(b.at)) });
};

/**
 * POST …/orders/:id/refunds/:seq/received: an online refund reached the guest, or one handed
 * back in person the way it went (ADR-107). The mock has no cash drawer.
 */
export const refundReceived: Handler = async (ctx, { params, body, headers }) => {
  const account = signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, params.branchId);
  const order = await storedOrder(ctx, branch, params.id);
  const id = `${order.id}-T${params.seq}`;
  const ledger = order.payment.transactions ?? [];
  const entry = ledger.find((t) => t.id === id && t.kind === 'refund');
  if (!entry) fail(404, 'not_found');
  const now = new Date(ctx.now());
  if (entry.status !== 'started') return ok(liveOrder(order, now.getTime(), branch));
  const way = isObject(body) && typeof body.method === 'string' ? body.method : 'cash';
  if (
    entry.channel === 'inPerson' &&
    way !== 'cash' &&
    (way === 'online' || !refundWays(order, branch.payments.atTable).ways.includes(way))
  ) {
    fail(400, 'invalid_request');
  }
  const handed =
    entry.channel === 'inPerson'
      ? { ...entry, status: 'done' as const, method: way, by: account.name }
      : { ...entry, status: 'done' as const };
  const transactions = ledger.map((t) => (t.id === id ? handed : t));
  return saveOrder(ctx, branch, { ...order, payment: { ...order.payment, transactions } }, now);
};

/**
 * PATCH /admin/branches/:branchId/orders/:id/payments/:seq: fix how a payment in person was
 * paid (restaurant-backend › ADR-073). The mock's one account is the owner, who may always; it
 * has no cash drawer, so nothing else is checked.
 */
export const fixPayment: Handler = async (ctx, { params, body, headers }) => {
  signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, params.branchId);
  const method = atTableMethod(branch, body);
  const labels = await ctx.seed.orderLabels(branch);
  const order = await storedOrder(ctx, branch, params.id);
  const id = `${order.id}-T${params.seq}`;
  const ledger = order.payment.transactions ?? [];
  const entry = ledger.find((t) => t.id === id);
  if (!entry) fail(404, 'not_found');
  if (
    entry.kind !== 'payment' ||
    entry.channel !== 'inPerson' ||
    entry.method === 'deposit' ||
    entry.amount + (entry.tip ?? 0) <= 0
  ) {
    fail(409, 'payment_not_fixable');
  }
  const transactions = ledger.map((t) => (t.id === id ? { ...t, method } : t));
  // One way paid: the bill's "paid by" follows.
  const inPerson = transactions.filter((t) => t.kind === 'payment' && t.channel === 'inPerson');
  const detail = inPerson.length === 1 ? labels.atTableName(method) : order.payment.detail;
  const fixed: Order = {
    ...order,
    payment: { ...order.payment, transactions, ...(detail ? { detail } : {}) },
  };
  return saveOrder(ctx, branch, fixed, new Date(ctx.now()));
};

/** POST /admin/branches/:branchId/orders/:id/refund */
export const refundOrder: Handler = async (ctx, { params, body, headers }) => {
  const account = signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, params.branchId);
  const reason = REFUND_REASONS.find((r) => isObject(body) && r === body.reason);
  const amount = amountField(branch, body, 'amount');
  if (!reason || amount === undefined || amount <= 0) fail(400, 'invalid_request');
  const rawNote = isObject(body) && typeof body.note === 'string' ? body.note.trim() : '';
  const order = await storedOrder(ctx, branch, params.id);
  const now = new Date(ctx.now());
  const live = liveOrder(order, now.getTime(), branch);
  const entryId = isObject(body) ? body.entryId : undefined;
  const given = madeBefore(ctx, order.id, entryId);
  if (given !== undefined && given !== amount) fail(409, 'entry_changed', { amount: given });
  if (given !== undefined) return ok(live);
  const available = refundable(live);
  if (available <= 0) fail(409, 'nothing_to_refund');
  if (amount > available) fail(400, 'invalid_request');
  // The way back (ADR-106), as the server checks it.
  const way = isObject(body) && typeof body.method === 'string' ? body.method : undefined;
  if (way !== undefined && !refundWays(live, branch.payments.atTable).ways.includes(way)) {
    fail(400, 'invalid_request');
  }
  // The dishes it's for, as the server checks them (orders › refund-items.ts).
  const picks = refundPicks(body);
  if (refundNeedsItems(reason) && picks.length === 0) fail(400, 'invalid_request');
  const lines = new Map(refundableLines(live).map((l) => [refundLineKey(l), l]));
  if (picks.some((p) => p.quantity > (lines.get(refundLineKey(p))?.left ?? 0))) {
    fail(400, 'invalid_request');
  }
  if (picks.length > 0 && amount > valueOfPicks(live, picks, branch.currency.minorUnit)) {
    fail(400, 'invalid_request');
  }
  const minor = branch.currency.minorUnit;
  const weights = picks.map((p) => {
    const line = lines.get(refundLineKey(p));
    return line ? Math.round(line.item.unitPrice * minor) * p.quantity : 0;
  });
  const weightTotal = weights.reduce((sum, w) => sum + w, 0);
  let leftMinor = Math.round(amount * minor);
  const items = picks.map((p, i) => {
    const line = lines.get(refundLineKey(p));
    const share =
      i === picks.length - 1
        ? leftMinor
        : weightTotal > 0
          ? Math.floor((Math.round(amount * minor) * weights[i]!) / weightTotal)
          : 0;
    leftMinor -= share;
    return {
      round: p.round,
      position: p.position,
      name: line?.item.name ?? '',
      ...(line?.item.variant ? { variant: line.item.variant } : {}),
      quantity: p.quantity,
      amount: share / minor,
    };
  });
  // The bill stays settled: the refund is recorded beside it.
  const refunded: Order = {
    ...order,
    payment: { ...order.payment, refundAmount: (order.payment.refundAmount ?? 0) + amount },
  };
  const answer = saveOrder(
    ctx,
    branch,
    withRefund(
      refunded,
      order,
      {
        amount,
        reason,
        at: now.toISOString(),
        by: account.name,
        ...(rawNote ? { note: rawNote.slice(0, MAX_REFUND_NOTE) } : {}),
        ...(items.length > 0 ? { items } : {}),
      },
      // Left out (older screens): as before, online after an online payment, else cash now.
      way ?? (refundWays(live, []).ways.includes('online') ? 'online' : 'cash'),
    ),
    now,
  );
  rememberMade(ctx, order.id, entryId, amount);
  return answer;
};

/** A refund body's dishes: whole lines and counts only (anything else: 400). */
function refundPicks(body: unknown): { round: number; position: number; quantity: number }[] {
  if (!isObject(body) || body.items === undefined) return [];
  if (!Array.isArray(body.items)) fail(400, 'invalid_request');
  return body.items.map((raw: unknown) => {
    const ok =
      isObject(raw) &&
      Number.isInteger(raw.round) &&
      Number.isInteger(raw.position) &&
      Number.isInteger(raw.quantity) &&
      (raw.quantity as number) > 0;
    if (!ok) fail(400, 'invalid_request');
    return {
      round: raw.round as number,
      position: raw.position as number,
      quantity: raw.quantity as number,
    };
  });
}

/**
 * What the collect form showed as due (`due`) isn't what's due now: 409 bill_changed, nothing
 * taken (as the server, ADR-103). Not sent: as before.
 */
function billUnchanged(branch: Branch, body: unknown, due: Price) {
  const shown = amountField(branch, body, 'due');
  const minor = (n: Price) => Math.round(n * branch.currency.minorUnit);
  if (shown !== undefined && minor(shown) !== minor(due)) fail(409, 'bill_changed', { due });
}

/** POST /admin/branches/:branchId/tables/:table/payment */
export const collectTablePayment: Handler = async (ctx, { params, body, headers }) => {
  const account = signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, params.branchId);
  const method = atTableMethod(branch, body);
  const tip = amountField(branch, body, 'tip');
  const waived = waiverField(branch, body);
  const labels = await ctx.seed.orderLabels(branch);
  const table = Number(params.table);
  const { orders, now } = await floorActivity(ctx, branch);
  const clock = createClock(branch);
  // Sent again (the first answer was lost): the orders it paid, as the server answers them.
  const entryId = isObject(body) ? body.entryId : undefined;
  const before = orders.filter((o) => madeBefore(ctx, o.id, entryId) !== undefined);
  if (before.length > 0) return ok({ orders: before } satisfies TablePaymentResponse);
  // The orders the form showed (still at the table), else today's there.
  const shown =
    isObject(body) && Array.isArray(body.orders) ? new Set(body.orders as unknown[]) : null;
  const due = orders.filter(
    (o) =>
      o.mode === 'dineIn' &&
      o.table === table &&
      (shown ? shown.has(o.id) : isToday(o.placedAt, new Date(now), clock)) &&
      amountDue(o) > 0,
  );
  if (due.length === 0) fail(409, 'nothing_to_pay');
  billUnchanged(
    branch,
    body,
    due.reduce((sum, o) => sum + amountDue(o), 0),
  );
  // What's left of the table's bill comes off its latest orders first.
  let toWaive = waived?.amount ?? 0;
  if (toWaive > due.reduce((sum, o) => sum + amountDue(o), 0)) fail(400, 'invalid_request');
  const waivedOn = new Map<string, Price>();
  for (const o of [...due].sort((a, b) => Date.parse(b.placedAt) - Date.parse(a.placedAt))) {
    const part = Math.min(amountDue(o), toWaive);
    toWaive -= part;
    waivedOn.set(o.id, part);
  }
  const paid: Order[] = [];
  const at = new Date(now).toISOString();
  for (const [index, { id }] of due.entries()) {
    const stored = await storedOrder(ctx, branch, id);
    // One tip for the table, recorded with the first order's payment.
    const part = waivedOn.get(id) ?? 0;
    const order = takenInPerson(stored, {
      amount: amountDue(stored) - part,
      waived: waived && part > 0 ? { amount: part, reason: waived.reason } : undefined,
      method,
      detail: labels.atTableName(method),
      at,
      by: account.name,
      tip: index === 0 ? tip : undefined,
    });
    ctx.db.orders.write(ctx.db.orders.read().map((o) => (o.id === id ? order : o)));
    rememberMade(ctx, id, entryId, amountDue(stored) - part);
    paid.push(liveOrder(order, now, branch));
  }
  await closeBillRequests(ctx, branch, table, account.name);
  const response: TablePaymentResponse = { orders: paid };
  return ok(response);
};

/** The status of one round as the kitchen has it now (an order without rounds is one round). */
export const liveRoundStatus = (live: Order, number: number) =>
  live.rounds
    ? live.rounds.find((r) => r.number === number)?.status
    : number === 1
      ? live.status
      : undefined;

/** PATCH /admin/branches/:branchId/orders/:id/rounds/:round */
export const editStaffRound: Handler = async (ctx, { params, body: raw, headers }) => {
  const staff = await staffContext(ctx, headers, params.branchId);
  const { branch, menu, promotions, labels, now } = staff;
  const body = objectBody(raw);
  const order = await storedOrder(ctx, branch, params.id);
  const number = Number(params.round);
  const live = liveOrder(order, now.getTime(), branch);
  if (live.status === 'cancelled') fail(409, 'order_closed');
  const status = liveRoundStatus(live, number);
  if (!status || status === 'cancelled') fail(404, 'not_found');
  // Once the food is ready (or served), it can't be changed: add a round or cancel instead.
  if (status !== 'received' && status !== 'preparing') fail(409, 'window_closed');

  // What was ordered keeps its price and offer; what's new takes today's (lib/keptPrices).
  const was = roundsOf(order).find((r) => r.number === number)?.items ?? [];
  const rows = keepOrderedPrices(
    offerLines(body, branch, { ...staff, pricedAt: now }, { changing: true }),
    was,
    menu,
  );
  assertMoreOrderable(rows, menu);
  const items = toOrderItems(billedLines(rows), menu, labels.lineLabels);
  const kitchenNote = kitchenNoteOf(body) || undefined;
  const rounds = roundsOf(order).map((r) =>
    r.number === number ? { ...r, items, kitchenNote } : r,
  );
  const next = withRounds(order, rounds, branch, findPromo(promotions.codes, order.promoCode));
  // Already paid more than the new total: the difference goes back to the guest.
  const settled = settlePayment(order, paidAmount(order), next.total);
  const updated = withRefund({ ...next, payment: settled.payment }, order, {
    amount: settled.refunded,
    reason: 'changed',
    at: now.toISOString(),
    by: staff.account.name,
  });
  ctx.db.orders.write(ctx.db.orders.read().map((o) => (o.id === order.id ? updated : o)));
  const response: OrderChangeResponse = {
    order: liveOrder(updated, now.getTime(), branch),
    refunded: settled.refunded,
  };
  return ok(response);
};

/** POST /admin/branches/:branchId/orders/:id/cancel */
export const cancelByStaff: Handler = async (ctx, { params, body, headers }) => {
  const account = signedInAccount(ctx, headers);
  const branch = await adminBranch(ctx, headers, params.branchId);
  const reason = CANCEL_REASONS.find((r) => isObject(body) && r === body.reason);
  if (!reason) fail(400, 'invalid_request');
  const labels = await ctx.seed.orderLabels(branch);
  const order = await storedOrder(ctx, branch, params.id);
  const now = new Date(ctx.now());
  // Served, picked up, delivered or already cancelled: too late. A delivery delivered only by
  // the clock and unpaid (refused at the door) still can be.
  const live = liveOrder(order, now.getTime(), branch);
  if (isFinished(live) && !live.deliveredByClock) fail(409, 'order_closed');
  const time = createClock(branch).dateTime(now);
  const cancelled = { status: 'cancelled' as const, time };
  const { payment, refunded } = cancelledPayment(order);
  const next: Order = {
    ...order,
    ...(order.rounds
      ? {
          rounds: order.rounds.map((r) =>
            r.status === 'cancelled'
              ? r
              : { ...r, status: 'cancelled', timeline: [...r.timeline, cancelled] },
          ),
        }
      : {}),
    status: 'cancelled',
    cancelledBy: 'restaurant',
    cancelReason: labels.cancelReason(reason),
    timeline: [...order.timeline, cancelled],
    payment,
  };
  return saveOrder(
    ctx,
    branch,
    withRefund(next, order, {
      amount: refunded,
      reason: 'cancelled',
      at: now.toISOString(),
      by: account.name,
    }),
    now,
  );
};
