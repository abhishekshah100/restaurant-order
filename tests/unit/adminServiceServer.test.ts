import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiResponse } from '@/api/client';
import type {
  AddRoundResponse,
  AdminOrdersResponse,
  AdminSignInResponse,
  ApiErrorBody,
  BranchServiceResponse,
  CreateServiceRequestResponse,
  FloorPlanResponse,
  OrderChangeResponse,
  TablePaymentResponse,
  ResolveRequestResponse,
  ServiceRequestListResponse,
  TableDetailResponse,
} from '@/api/contracts';
import { MOCK_KEYS } from '@/api/mock/db';
import { DEMO_ADMIN } from '@/api/mock/demoAdmin';
import { MINUTE_MS } from '@/api/mock/rules';
import { defaultConfig, orderLine, unitPrice } from '@/lib/cartLine';
import type { Dish } from '@/types/menu';
import type { Order } from '@/types/order';
import type { GuestSession } from '@/types/session';
import { createTestServer, testMenu } from '../apiState';

/*
 * The floor staff's endpoints on the mock server: GET /admin/branches/:branchId/service (counts,
 * queue, tables), POST /admin/service-requests/:id/resolve and POST
 * /admin/branches/:branchId/orders/:id/served, with what the guest sees afterwards. Dine-in food
 * is ready 18 minutes after it's ordered.
 */

const START = Date.parse('2026-10-14T19:00:00+05:30');
const READY_AFTER = 18 * MINUTE_MS;
let now = START;
const server = createTestServer(() => now);

const call = (
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => server({ method, path, body, headers }) as Promise<ApiResponse>;
const error = (res: ApiResponse) => (res.body as ApiErrorBody).error;

const PHONES = { 'blr-indiranagar': '9876543210', 'ktm-thamel': '9841234567' } as const;
type BranchId = keyof typeof PHONES;

let admin: Record<string, string>;

beforeEach(async () => {
  now = START;
  window.localStorage.clear();
  window.sessionStorage.clear();
  const res = await call('POST', 'admin/sessions', {
    identity: DEMO_ADMIN.email,
    password: DEMO_ADMIN.password,
  });
  admin = { authorization: `Bearer ${(res.body as AdminSignInResponse).token}` };
});

async function guest(
  branchId: BranchId = 'blr-indiranagar',
  start: Record<string, unknown> = { mode: 'dineIn', table: 12 },
): Promise<GuestSession> {
  const session = (await call('POST', 'sessions', { branchId, ...start })).body as GuestSession;
  const phone = PHONES[branchId];
  await call('POST', 'otp', { sessionId: session.id, phone });
  await call('POST', 'otp/verify', { sessionId: session.id, phone, code: '123456' });
  return session;
}

function linesOf(branchId: string, slug = 'dahi-kebab', quantity = 2) {
  const dish = testMenu(branchId).getDish(slug) as Dish;
  const config = defaultConfig(dish);
  return [orderLine({ ...config, key: slug, quantity, unitPrice: unitPrice(dish, config) })];
}

async function place(session: GuestSession, extra: Record<string, unknown> = {}): Promise<Order> {
  const res = await call('POST', 'orders', {
    sessionId: session.id,
    customerName: 'Ananya Rao',
    method: 'counter',
    kitchenNote: '',
    lines: linesOf(session.branchId),
    fulfilment: { mode: 'dineIn' },
    ...extra,
  });
  expect(res.status).toBe(201);
  return res.body as Order;
}

const callWaiter = async (session: GuestSession, reason = 'water', note?: string) =>
  (
    (
      await call('POST', 'service-requests', {
        sessionId: session.id,
        kind: 'waiter',
        reason,
        note,
      })
    ).body as CreateServiceRequestResponse
  ).request;

const floor = async (branchId: BranchId = 'blr-indiranagar') => {
  const res = await call('GET', `admin/branches/${branchId}/service`, undefined, admin);
  expect(res.status).toBe(200);
  return res.body as BranchServiceResponse;
};

const served = (
  orderId: string,
  body: unknown = {},
  headers = admin,
  branchId: BranchId = 'blr-indiranagar',
) => call('POST', `admin/branches/${branchId}/orders/${orderId}/served`, body, headers);

describe('GET /admin/branches/:branchId/service (mock)', () => {
  it('counts and lists what needs doing at the branch', async () => {
    const atTwelve = await guest();
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    await callWaiter(atTwelve, 'water', '  No ice, please  ');
    now += MINUTE_MS;
    await call('POST', 'service-requests', { sessionId: atFive.id, kind: 'bill', scope: 'table' });
    const order = await place(atFive);

    let service = await floor();
    expect(service.counts).toEqual({
      waiterCalls: 1,
      billRequests: 1,
      readyToServe: 0,
      // The drawn history's two unpaid orders at table 12 today, and the new one.
      unpaid: 3,
    });
    expect(service.requests.map((r) => [r.kind, r.table])).toEqual([
      ['waiter', 12],
      ['bill', 5],
    ]);
    expect(service.requests[0]).toMatchObject({ reason: 'water', note: 'No ice, please' });
    expect(service.orders.find((o) => o.id === order.id)).toMatchObject({
      id: order.id,
      table: 5,
      status: 'received',
      itemCount: 2,
      due: order.total,
      readyRounds: [],
    });
    expect(service.tables.find((t) => t.table === 12)?.status).toBe('needsWaiter');
    expect(service.tables.find((t) => t.table === 5)?.status).toBe('wantsBill');

    // Ready 18 minutes after it was ordered: on the queue (and counted) until it's served.
    now = Date.parse(order.placedAt) + READY_AFTER;
    service = await floor();
    expect(service.counts.readyToServe).toBe(1);
    expect(service.orders.find((o) => o.id === order.id)?.readyRounds).toEqual([
      {
        round: 1,
        itemCount: 2,
        readyAt: new Date(now).toISOString(),
        items: [expect.objectContaining({ quantity: 2 })],
      },
    ]);
  });

  it('keeps each branch to its own requests and orders', async () => {
    await callWaiter(await guest('ktm-thamel', { mode: 'dineIn', table: 4 }));
    expect((await floor()).counts.waiterCalls).toBe(0);
    const thamel = await floor('ktm-thamel');
    expect(thamel.counts.waiterCalls).toBe(1);
    expect(thamel.tables).toEqual([
      expect.objectContaining({ table: 4, status: 'needsWaiter', orderCount: 0 }),
    ]);
  });

  it('shows takeaway orders without a table, and their ready round', async () => {
    const away = await guest('ktm-thamel', { mode: 'takeaway' });
    const order = await place(away, {
      method: 'pickup',
      fulfilment: { mode: 'takeaway', pickupAt: null },
    });
    now = Date.parse(order.pickup!.at);
    const service = await floor('ktm-thamel');
    const summary = service.orders.find((o) => o.id === order.id);
    expect(summary).toMatchObject({ mode: 'takeaway', status: 'ready' });
    expect(summary).not.toHaveProperty('table');
    expect(service.counts.readyToServe).toBe(1);
    expect(service.tables).toEqual([]);
  });

  it('answers 401 without a session and 403 for a branch the admin does not manage', async () => {
    const anonymous = await call('GET', 'admin/branches/blr-indiranagar/service');
    expect(anonymous.status).toBe(401);
    expect(error(anonymous)).toBe('unauthorized');
    const other = await call('GET', 'admin/branches/nowhere/service', undefined, admin);
    expect(other.status).toBe(403);
    expect(error(other)).toBe('forbidden');
  });
});

describe('POST /admin/service-requests/:id/resolve (mock)', () => {
  it("takes the request off the queue and the guest's pending list, idempotently", async () => {
    const session = await guest();
    const request = await callWaiter(session);
    now += 2 * MINUTE_MS;

    const res = await call(
      'POST',
      `admin/service-requests/${request.id}/resolve`,
      undefined,
      admin,
    );
    expect(res.status).toBe(200);
    const { request: resolved } = res.body as ResolveRequestResponse;
    expect(resolved).toMatchObject({ id: request.id, resolvedAt: new Date(now).toISOString() });

    expect((await floor()).counts.waiterCalls).toBe(0);
    const pending = await call('GET', `sessions/${session.id}/service-requests`);
    expect((pending.body as ServiceRequestListResponse).requests).toEqual([]);

    now += MINUTE_MS;
    const again = await call(
      'POST',
      `admin/service-requests/${request.id}/resolve`,
      undefined,
      admin,
    );
    expect(again.body).toEqual(res.body);
    // The guest can call again: a new request.
    expect((await callWaiter(session)).id).not.toBe(request.id);
  });

  it('is kept in localStorage, where staff in another tab can read it', async () => {
    const request = await callWaiter(await guest());
    expect(window.localStorage.getItem(MOCK_KEYS.serviceRequests)).toContain(request.id);
    expect(window.sessionStorage.getItem(MOCK_KEYS.serviceRequests)).toBeNull();
  });

  it('answers 404 for an unknown or lapsed request, 401 and 403 as the service read', async () => {
    const missing = await call('POST', 'admin/service-requests/nope/resolve', undefined, admin);
    expect(missing.status).toBe(404);
    expect(error(missing)).toBe('not_found');

    const request = await callWaiter(await guest());
    const anonymous = await call('POST', `admin/service-requests/${request.id}/resolve`);
    expect(anonymous.status).toBe(401);

    now += 30 * MINUTE_MS;
    const lapsed = await call(
      'POST',
      `admin/service-requests/${request.id}/resolve`,
      undefined,
      admin,
    );
    expect(lapsed.status).toBe(404);
  });
});

describe('POST /admin/branches/:branchId/orders/:id/served (mock)', () => {
  it('serves a ready order: it leaves the queue and the guest sees Served', async () => {
    const session = await guest();
    const order = await place(session);
    expect(error(await served(order.id))).toBe('not_ready');

    now = Date.parse(order.placedAt) + READY_AFTER + MINUTE_MS;
    const res = await served(order.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: order.id, status: 'served', live: false });

    const tracked = (await call('GET', `orders/${order.id}`)).body as Order;
    expect(tracked.status).toBe('served');
    expect(tracked.items.every((item) => item.status === 'served')).toBe(true);
    expect((await floor()).counts.readyToServe).toBe(0);

    // Idempotent.
    expect((await served(order.id)).body).toEqual(res.body);
  });

  it('serves one round of a running order', async () => {
    const session = await guest();
    const order = await place(session);
    now += 2 * MINUTE_MS;
    const second = await call('POST', `orders/${order.id}/rounds`, {
      sessionId: session.id,
      lines: linesOf(session.branchId, 'dahi-kebab', 1),
      kitchenNote: '',
    });
    expect(second.status).toBe(201);

    // Both rounds ready (the first is served by the kitchen's own timing at 22 minutes).
    now = Date.parse(order.placedAt) + READY_AFTER + 2 * MINUTE_MS;
    expect((await floor()).counts.readyToServe).toBe(2);

    expect(error(await served(order.id, { round: 3 }))).toBe('invalid_request');
    const res = await served(order.id, { round: 1 });
    const rounds = (res.body as Order).rounds!;
    expect(rounds.map((r) => r.status)).toEqual(['served', 'ready']);
    const service = await floor();
    expect(service.counts.readyToServe).toBe(1);
    expect(service.orders.find((o) => o.id === order.id)?.readyRounds).toEqual([
      expect.objectContaining({ round: 2, itemCount: 1 }),
    ]);
  });

  it('hands a takeaway order over: Handed over', async () => {
    const away = await guest('ktm-thamel', { mode: 'takeaway' });
    const order = await place(away, {
      method: 'pickup',
      fulfilment: { mode: 'takeaway', pickupAt: null },
    });
    now = Date.parse(order.pickup!.at) + MINUTE_MS;
    expect((await served(order.id, {}, admin, 'ktm-thamel')).body).toMatchObject({
      status: 'pickedUp',
    });
  });

  it('answers 404, 401 and 403', async () => {
    expect(error(await served('Z999'))).toBe('not_found');
    const order = await place(await guest());
    expect((await served(order.id, {}, {})).status).toBe(401);
    // Another branch's address doesn't find it (audit M9).
    expect(error(await served(order.id, {}, admin, 'ktm-thamel'))).toBe('not_found');

    // The drawn history is already served (A097) or still cooking (A101).
    expect((await served('A097')).status).toBe(200);
    expect(error(await served('A101'))).toBe('not_ready');
  });

  it('still answers the old address without the branch (ADR-098)', async () => {
    const order = await place(await guest());
    expect(error(await call('POST', `admin/orders/${order.id}/served`, {}, admin))).toBe(
      'not_ready',
    );
  });
});

describe('GET /admin/branches/:branchId/tables (mock)', () => {
  const plan = async (branchId: BranchId = 'blr-indiranagar') => {
    const res = await call('GET', `admin/branches/${branchId}/tables`, undefined, admin);
    expect(res.status).toBe(200);
    return res.body as FloorPlanResponse;
  };
  const tableFive = async () =>
    (await plan()).floors.flatMap((f) => f.tables).find((t) => t.table === 5);

  it("lists each area's tables, free until a guest orders", async () => {
    const floors = (await plan()).floors;
    expect(floors.map((f) => [f.id, f.name, f.tables.length])).toEqual([
      ['ground', 'Ground floor', 8],
      ['first', 'First floor', 6],
      ['outdoor', 'Outdoor', 4],
    ]);
    expect(await tableFive()).toEqual({
      table: 5,
      seats: 6,
      status: 'available',
      freed: false,
      disabled: false,
      orderCount: 0,
      due: 0,
    });
    expect((await plan('ktm-thamel')).floors.map((f) => f.name)).toEqual([
      'Ground floor',
      'First floor',
      'Courtyard',
    ]);
  });

  it('shows why a table needs a person: waiter, then bill, then food, then eating', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const order = await place(atFive);
    expect(await tableFive()).toMatchObject({
      status: 'ordering',
      orderCount: 1,
      due: order.total,
      seatedAt: order.placedAt,
    });

    await call('POST', 'service-requests', { sessionId: atFive.id, kind: 'bill', scope: 'mine' });
    expect((await tableFive())?.status).toBe('wantsBill');
    const waiterCall = await callWaiter(atFive);
    expect((await tableFive())?.status).toBe('needsWaiter');

    await call('POST', `admin/service-requests/${waiterCall.id}/resolve`, undefined, admin);
    expect((await tableFive())?.status).toBe('wantsBill');

    now += READY_AFTER;
    await served(order.id);
    const bill = (await floor()).requests.find((r) => r.kind === 'bill');
    await call('POST', `admin/service-requests/${bill?.id}/resolve`, undefined, admin);
    // Served, not paid: still at the table.
    expect((await tableFive())?.status).toBe('eating');
  });

  it('needs a staff session', async () => {
    const res = await call('GET', 'admin/branches/blr-indiranagar/tables');
    expect(res.status).toBe(401);
  });
});

describe('GET /admin/branches/:branchId/tables/:table (mock)', () => {
  const detail = (table: number | string) =>
    call('GET', `admin/branches/blr-indiranagar/tables/${table}`, undefined, admin);

  it('has the area, the open orders in full and the open requests', async () => {
    const first = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const second = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const older = await place(first);
    now += MINUTE_MS;
    const newer = await place(second, { customerName: 'Karan' });
    const request = await callWaiter(second, 'cutlery');

    const res = await detail(5);
    expect(res.status).toBe(200);
    const body = res.body as TableDetailResponse;
    expect(body).toMatchObject({
      table: 5,
      seats: 6,
      floor: { id: 'ground', name: 'Ground floor' },
      status: 'needsWaiter',
      orderCount: 2,
      due: older.total + newer.total,
      seatedAt: older.placedAt,
    });
    expect(body.orders.map((o) => o.id)).toEqual([newer.id, older.id]);
    expect(body.orders[0]!.items[0]).toMatchObject({ dishSlug: 'dahi-kebab', quantity: 2 });
    expect(body.requests.map((r) => r.id)).toEqual([request.id]);
  });

  it('is 404 for a table on no area', async () => {
    expect((await detail(99)).status).toBe(404);
    expect((await detail('five')).status).toBe(404);
  });
});

describe('Orders a waiter takes at the table (mock)', () => {
  const take = (table: number | string, body: unknown, headers = admin) =>
    call('POST', `admin/branches/blr-indiranagar/tables/${table}/orders`, body, headers);
  const addTo = (orderId: string, body: unknown, branchId = 'blr-indiranagar') =>
    call('POST', `admin/branches/${branchId}/orders/${orderId}/rounds`, body, admin);
  const lines = linesOf('blr-indiranagar');

  it('takes a new order at a table: dine-in, at the counter, taken by the waiter', async () => {
    const res = await take(6, { customerName: ' Table 6 guest ', kitchenNote: ' No ice ', lines });
    expect(res.status).toBe(201);
    const order = res.body as Order;
    expect(order).toMatchObject({
      mode: 'dineIn',
      table: 6,
      customerName: 'Table 6 guest',
      status: 'received',
      kitchenNote: 'No ice',
      payment: { method: 'counter', status: 'unpaid' },
    });
    expect(order.sessionId).toBeUndefined();
    expect(order.timeline[0]!.note).toBe(`Taken by ${DEMO_ADMIN.name}`);
    // Priced by the server: the item total plus GST.
    expect(order.total).toBeGreaterThan(order.itemTotal);

    const table = (await call('GET', 'admin/branches/blr-indiranagar/tables/6', undefined, admin))
      .body as TableDetailResponse;
    expect(table).toMatchObject({ status: 'ordering', orderCount: 1, due: order.total });
  });

  it('refuses a missing name, a table on no area, an empty order and no session', async () => {
    expect((await take(6, { customerName: '  ', lines })).status).toBe(400);
    expect((await take(99, { customerName: 'Guest', lines })).status).toBe(404);
    expect((await take(6, { customerName: 'Guest', lines: [] })).status).toBe(422);
    expect((await take(6, { customerName: 'Guest', lines }, {})).status).toBe(401);
  });

  it("adds a round to a guest's running order, on the same bill", async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    now += 10 * MINUTE_MS;

    const res = await addTo(placed.id, {
      kitchenNote: 'With the mains',
      lines: linesOf('blr-indiranagar', 'dahi-kebab', 1),
    });
    expect(res.status).toBe(201);
    const order = res.body as Order;
    expect(order.rounds?.map((r) => [r.number, r.status])).toEqual([
      [1, 'preparing'],
      [2, 'received'],
    ]);
    expect(order.rounds?.[1]).toMatchObject({ kitchenNote: 'With the mains' });
    expect(order.rounds?.[1]!.timeline[0]!.note).toBe(`Taken by ${DEMO_ADMIN.name}`);
    expect(order.total).toBeGreaterThan(placed.total);
    expect(order.payment).toMatchObject({ method: 'counter', status: 'unpaid' });

    // The guest sees it on their order.
    const mine = (await call('GET', `orders/${placed.id}`)).body as Order;
    expect(mine.rounds).toHaveLength(2);
    expect(mine.total).toBe(order.total);
  });

  it('only adds to an open dine-in order at the branch', async () => {
    const pickup = await guest('blr-indiranagar', { mode: 'takeaway' });
    const takeaway = await place(pickup, {
      method: 'pickup',
      fulfilment: { mode: 'takeaway', pickupAt: null },
    });
    expect((await addTo(takeaway.id, { lines })).status).toBe(409);
    expect((await addTo('A999', { lines })).status).toBe(404);

    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    expect((await addTo(placed.id, { lines }, 'ktm-thamel')).status).toBe(404);
  });
  it('never adds to a bill paid in full: more is a new order, as the backend says', async () => {
    const order = (await take(6, { customerName: 'Asha', lines })).body as Order;
    const pay = (await call(
      'POST',
      `admin/branches/blr-indiranagar/orders/${order.id}/payment`,
      { method: 'cash' },
      admin,
    )) as { status: number };
    expect(pay.status).toBe(200);
    const refused = await addTo(order.id, { lines });
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: 'bill_paid' });
    expect((await take(6, { customerName: 'Asha', lines })).status).toBe(201);
  });
});

describe('POST /admin/service-requests/:id/acknowledge (mock)', () => {
  const acknowledge = (id: string, headers = admin) =>
    call('POST', `admin/service-requests/${id}/acknowledge`, undefined, headers);

  it('says who is on the way; the request stays open and the guest sees it', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const request = await callWaiter(atFive);
    now += MINUTE_MS;

    const res = await acknowledge(request.id);
    expect(res.status).toBe(200);
    expect((res.body as ResolveRequestResponse).request).toMatchObject({
      acknowledgedBy: DEMO_ADMIN.name,
      acknowledgedAt: new Date(now).toISOString(),
    });
    // Again: whoever said it first stays.
    now += MINUTE_MS;
    const again = (await acknowledge(request.id)).body as ResolveRequestResponse;
    expect(again.request.acknowledgedAt).toBe(new Date(now - MINUTE_MS).toISOString());

    const open = (await floor()).requests.find((r) => r.id === request.id);
    expect(open?.acknowledgedBy).toBe(DEMO_ADMIN.name);
    const mine = (await call('GET', `sessions/${atFive.id}/service-requests`))
      .body as ServiceRequestListResponse;
    expect(mine.requests[0]).toMatchObject({ acknowledgedBy: DEMO_ADMIN.name });
  });

  it('lists a request dealt with under done, with who and when, for 30 minutes', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const request = await callWaiter(atFive);
    now += 2 * MINUTE_MS;
    await call('POST', `admin/service-requests/${request.id}/resolve`, undefined, admin);

    const service = await floor();
    expect(service.requests).toHaveLength(0);
    expect(service.doneRequests).toEqual([
      expect.objectContaining({
        id: request.id,
        resolvedBy: DEMO_ADMIN.name,
        resolvedAt: new Date(now).toISOString(),
      }),
    ]);
    expect((await acknowledge(request.id)).status).toBe(409);

    now += 31 * MINUTE_MS;
    expect((await floor()).doneRequests).toHaveLength(0);
  });

  it('needs a staff session and a known request', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const request = await callWaiter(atFive);
    expect((await acknowledge(request.id, {})).status).toBe(401);
    expect((await acknowledge('nope')).status).toBe(404);
  });
});

describe('Orders for staff (mock)', () => {
  const list = async () => {
    const res = await call('GET', 'admin/branches/blr-indiranagar/orders', undefined, admin);
    expect(res.status).toBe(200);
    return (res.body as AdminOrdersResponse).orders;
  };
  const collect = (id: string, body: unknown) =>
    call('POST', `admin/branches/blr-indiranagar/orders/${id}/payment`, body, admin);
  const cancel = (id: string, body: unknown) =>
    call('POST', `admin/branches/blr-indiranagar/orders/${id}/cancel`, body, admin);

  it("lists today's orders in every mode, in full, newest first", async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const dineIn = await place(atFive);
    now += MINUTE_MS;
    const pickup = await guest('blr-indiranagar', { mode: 'takeaway' });
    const takeaway = await place(pickup, {
      method: 'pickup',
      fulfilment: { mode: 'takeaway', pickupAt: null },
    });

    const orders = await list();
    const ids = orders.map((o) => o.id);
    // Newest first.
    expect(ids.indexOf(takeaway.id)).toBeLessThan(ids.indexOf(dineIn.id));
    expect(orders.map((o) => o.placedAt)).toEqual(
      orders
        .map((o) => o.placedAt)
        .sort()
        .reverse(),
    );
    expect(orders.find((o) => o.id === takeaway.id)).toMatchObject({
      mode: 'takeaway',
      pickup: { asap: true },
    });
    expect(orders.find((o) => o.id === dineIn.id)?.items[0]).toMatchObject({
      dishSlug: 'dahi-kebab',
    });
    // The drawn history's orders today at this branch are listed too.
    expect(orders.length).toBeGreaterThan(2);
    expect(orders.every((o) => o.branchId === 'blr-indiranagar')).toBe(true);
  });

  it("collects the payment in person with one of the branch's methods", async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);

    expect((await collect(placed.id, { method: 'esewa' })).status).toBe(400);
    const res = await collect(placed.id, { method: 'cash' });
    expect(res.status).toBe(200);
    expect((res.body as Order).payment).toMatchObject({ status: 'paid', detail: 'Cash' });
    expect((await collect(placed.id, { method: 'card' })).status).toBe(409);

    // A drawn order can be collected too (the mock saves it the first time).
    const drawn = (await list()).find(
      (o) => o.payment.status === 'unpaid' && o.status !== 'cancelled',
    );
    if (drawn) expect((await collect(drawn.id, { method: 'upi' })).status).toBe(200);
  });

  it('cancels for the guest with a reason they can read, until it is served', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    expect((await cancel(placed.id, { reason: 'bored' })).status).toBe(400);

    const res = await cancel(placed.id, { reason: 'outOfStock' });
    expect(res.status).toBe(200);
    expect(res.body as Order).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'restaurant',
      cancelReason: 'An item ran out in the kitchen',
    });
    const mine = (await call('GET', `orders/${placed.id}`)).body as Order;
    expect(mine.status).toBe('cancelled');
    expect((await cancel(placed.id, { reason: 'other' })).status).toBe(409);
    expect((await collect(placed.id, { method: 'cash' })).status).toBe(409);

    const another = await place(atFive);
    now += READY_AFTER;
    await served(another.id);
    expect((await cancel(another.id, { reason: 'other' })).status).toBe(409);
  });
});

describe('Changing an order and paying at any time (mock)', () => {
  const change = (id: string, round: number, body: unknown) =>
    call('PATCH', `admin/branches/blr-indiranagar/orders/${id}/rounds/${round}`, body, admin);
  const collect = (id: string, method = 'cash') =>
    call('POST', `admin/branches/blr-indiranagar/orders/${id}/payment`, { method }, admin);
  const collectTable = (table: number, method = 'card') =>
    call('POST', `admin/branches/blr-indiranagar/tables/${table}/payment`, { method }, admin);

  it('keeps the price a dish was ordered at when its round is changed (ADR-124)', async () => {
    const placed = await place(await guest('blr-indiranagar', { mode: 'dineIn', table: 5 }));
    const [was] = placed.items;
    const price = was!.unitPrice + 30;
    const raised = await call(
      'PATCH',
      'admin/branches/blr-indiranagar/menu/prices',
      { prices: [{ dish: was!.dishSlug, was: was!.unitPrice, price }] },
      admin,
    );
    expect(raised.status).toBe(200);
    const more = linesOf('blr-indiranagar', was!.dishSlug, was!.quantity + 1);
    const { order } = (await change(placed.id, 1, { lines: more })).body as OrderChangeResponse;
    expect(order.items.map((i) => [i.quantity, i.unitPrice])).toEqual([
      [was!.quantity, was!.unitPrice],
      [1, price],
    ]);
  });

  it('lets a dish sold out since stay when its round is changed, not more of it (ADR-126)', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    const [was] = placed.items;
    const lines = (quantity: number) => linesOf('blr-indiranagar', was!.dishSlug, quantity);
    await call(
      'PATCH',
      `admin/branches/blr-indiranagar/menu/dishes/${was!.dishSlug}/availability`,
      { availability: { status: 'sold-out' } },
      admin,
    );
    const kept = await change(placed.id, 1, { lines: lines(was!.quantity) });
    expect((kept.body as OrderChangeResponse).order.total).toBe(placed.total);
    expect(await change(placed.id, 1, { lines: lines(was!.quantity + 1) })).toMatchObject({
      status: 422,
      body: { error: 'item_unavailable', items: [was!.name] },
    });
  });

  it('takes nothing when the bill changed after the form showed it (audit M3)', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const shown = await place(atFive);
    const cut = (await change(shown.id, 1, { lines: linesOf('blr-indiranagar', 'dahi-kebab', 1) }))
      .body as OrderChangeResponse;
    const pay = (id: string, due: number) =>
      call(
        'POST',
        `admin/branches/blr-indiranagar/orders/${id}/payment`,
        { method: 'cash', due },
        admin,
      );
    const refused = await pay(shown.id, shown.total);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: 'bill_changed', due: cut.order.total });
    expect(((await pay(shown.id, cut.order.total)).body as Order).payment.status).toBe('paid');

    // A table: the orders the form showed, and no others.
    const first = await place(atFive);
    const second = await place(atFive);
    const res = await call(
      'POST',
      'admin/branches/blr-indiranagar/tables/5/payment',
      { method: 'card', due: first.total, orders: [first.id] },
      admin,
    );
    expect((res.body as { orders: Order[] }).orders.map((o) => o.id)).toEqual([first.id]);
    // The other one was left to pay: the next payment at the table takes it alone.
    const rest = (await collectTable(5)).body as { orders: Order[] };
    expect(rest.orders.map((o) => o.id)).toEqual([second.id]);
  });

  it("changes a round the kitchen hasn't finished, and prices the tab again", async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive); // 2 × Dahi Kebab
    now += 10 * MINUTE_MS;

    const res = await change(placed.id, 1, {
      kitchenNote: 'One less, please',
      lines: linesOf('blr-indiranagar', 'dahi-kebab', 1),
    });
    expect(res.status).toBe(200);
    const { order, refunded } = res.body as OrderChangeResponse;
    expect(order.items[0]!.quantity).toBe(1);
    expect(order.total).toBeLessThan(placed.total);
    expect(order.rounds?.[0]).toMatchObject({ kitchenNote: 'One less, please' });
    expect(refunded).toBe(0);

    expect((await change(placed.id, 1, { lines: [] })).status).toBe(422);
    expect((await change(placed.id, 2, { lines: linesOf('blr-indiranagar') })).status).toBe(404);
    now += READY_AFTER;
    expect((await change(placed.id, 1, { lines: linesOf('blr-indiranagar') })).status).toBe(409);
  });

  it('takes payment in advance; a cut is given back, and more is a new order to pay', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    // Paid before the food arrives.
    const paid = (await collect(placed.id)).body as Order;
    expect(paid.payment.status).toBe('paid');

    const cut = (await change(placed.id, 1, { lines: linesOf('blr-indiranagar', 'dahi-kebab', 1) }))
      .body as OrderChangeResponse;
    expect(cut.refunded).toBe(placed.total - cut.order.total);

    // The paid bill never goes up (audit H3): more is refused there, and goes on a new order.
    const lines = linesOf('blr-indiranagar', 'dahi-kebab', 2);
    const refused = await call(
      'POST',
      `admin/branches/blr-indiranagar/orders/${placed.id}/rounds`,
      { lines },
      admin,
    );
    expect(refused.status).toBe(409);
    const more = (
      await call(
        'POST',
        'admin/branches/blr-indiranagar/tables/5/orders',
        { customerName: 'Asha', lines },
        admin,
      )
    ).body as Order;
    const table = (await call('GET', 'admin/branches/blr-indiranagar/tables/5', undefined, admin))
      .body as TableDetailResponse;
    // Only the new order is still to pay.
    expect(table.due).toBe(more.total);
  });

  it("collects the whole table's orders at once", async () => {
    const first = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const second = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    await place(first);
    await place(second, { customerName: 'Karan' });

    expect((await collectTable(5, 'bitcoin')).status).toBe(400);
    const res = await collectTable(5);
    expect(res.status).toBe(200);
    const { orders } = res.body as TablePaymentResponse;
    expect(orders).toHaveLength(2);
    expect(orders.every((o) => o.payment.status === 'paid' && o.payment.detail === 'Card')).toBe(
      true,
    );
    const table = (await call('GET', 'admin/branches/blr-indiranagar/tables/5', undefined, admin))
      .body as TableDetailResponse;
    expect(table.due).toBe(0);
    expect((await collectTable(5)).status).toBe(409);
  });
});

describe('Payments for staff: split bills, tips and refunds (mock)', () => {
  const collect = (id: string, body: unknown) =>
    call('POST', `admin/branches/blr-indiranagar/orders/${id}/payment`, body, admin);
  const refund = (id: string, body: unknown) =>
    call('POST', `admin/branches/blr-indiranagar/orders/${id}/refund`, body, admin);

  it('takes a split bill in shares, each recorded with who took it, the method and any tip', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    const half = Math.round(placed.total * 50) / 100;

    // More than what's due, or nothing, isn't a share.
    expect((await collect(placed.id, { method: 'cash', amount: placed.total + 1 })).status).toBe(
      400,
    );
    expect((await collect(placed.id, { method: 'cash', amount: 0 })).status).toBe(400);
    expect((await collect(placed.id, { method: 'cash', tip: -5 })).status).toBe(400);

    const first = (await collect(placed.id, { method: 'cash', amount: half, tip: 20 }))
      .body as Order;
    expect(first.payment).toMatchObject({ status: 'unpaid', paid: half });
    const second = (await collect(placed.id, { method: 'card' })).body as Order;
    expect(second.payment.status).toBe('paid');
    expect(second.payment.transactions).toEqual([
      expect.objectContaining({
        kind: 'payment',
        amount: half,
        channel: 'inPerson',
        method: 'cash',
        tip: 20,
        by: DEMO_ADMIN.name,
      }),
      expect.objectContaining({ kind: 'payment', amount: placed.total - half, method: 'card' }),
    ]);
  });

  it('refunds part or all of what was paid, the way it was paid, and the bill stays settled', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    // Nothing paid yet: nothing to give back.
    expect((await refund(placed.id, { amount: 10, reason: 'complaint' })).status).toBe(409);
    await collect(placed.id, { method: 'cash' });

    expect((await refund(placed.id, { amount: 10, reason: 'bored' })).status).toBe(400);
    expect((await refund(placed.id, { amount: placed.total + 1, reason: 'goodwill' })).status).toBe(
      400,
    );
    // A complaint or a wrong item names its dishes, never more than were served.
    const first = { round: 1, position: 0 };
    expect((await refund(placed.id, { amount: 50, reason: 'wrongItem' })).status).toBe(400);
    expect(
      (
        await refund(placed.id, {
          amount: 50,
          reason: 'wrongItem',
          items: [{ ...first, quantity: 99 }],
        })
      ).status,
    ).toBe(400);
    const part = (
      await refund(placed.id, {
        amount: 50,
        reason: 'wrongItem',
        note: 'Cold naan',
        items: [{ ...first, quantity: 1 }],
      })
    ).body as Order;
    expect(part.payment).toMatchObject({ status: 'paid', refundAmount: 50 });
    expect(part.payment.transactions?.at(-1)).toMatchObject({
      kind: 'refund',
      amount: 50,
      channel: 'inPerson',
      method: 'cash',
      reason: 'wrongItem',
      note: 'Cold naan',
      status: 'done',
      by: DEMO_ADMIN.name,
      items: [expect.objectContaining({ ...first, quantity: 1, amount: 50 })],
    });
    // The rest, then nothing more.
    expect(
      (await refund(placed.id, { amount: placed.total - 50, reason: 'goodwill' })).status,
    ).toBe(200);
    expect((await refund(placed.id, { amount: 1, reason: 'goodwill' })).status).toBe(409);
  });

  it('gives a refund and adds a round once when the same form is sent again', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    const add = (idempotencyKey: string) =>
      call(
        'POST',
        `admin/branches/blr-indiranagar/orders/${placed.id}/rounds`,
        { lines: linesOf('blr-indiranagar', 'garlic-naan', 1), idempotencyKey },
        admin,
      );
    expect((await add('key-round-1')).status).toBe(201);
    const again = await add('key-round-1');
    expect([again.status, (again.body as AddRoundResponse).alreadyAdded]).toEqual([200, 2]);
    expect((again.body as Order).rounds).toHaveLength(2);
    expect((await add('key-round-2')).status).toBe(201);

    await collect(placed.id, { method: 'cash' });
    const form = { entryId: 'form-1', amount: 50, reason: 'goodwill' };
    expect((await refund(placed.id, form)).status).toBe(200);
    const second = await refund(placed.id, form);
    expect(second.status).toBe(200);
    expect((second.body as Order).payment.refundAmount).toBe(50);
    const changed = await refund(placed.id, { ...form, amount: 60 });
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ error: 'entry_changed', amount: 50 });
    expect((await refund(placed.id, { ...form, entryId: 'form-2' })).status).toBe(200);
  });

  it('takes a payment once when the same form is sent again', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    const share = { method: 'cash', amount: 100, entryId: 'pay-1' };
    expect((await collect(placed.id, share)).status).toBe(200);
    const again = await collect(placed.id, share);
    expect(again.status).toBe(200);
    expect((again.body as Order).payment.paid).toBe(100);
    const changed = await collect(placed.id, { ...share, amount: 120 });
    expect(changed.status).toBe(409);
    expect(changed.body).toMatchObject({ error: 'entry_changed', amount: 100 });
    // The rest, as its own payment; then the first form sent again still answers.
    expect((await collect(placed.id, { method: 'cash', entryId: 'pay-2' })).status).toBe(200);
    const paid = await collect(placed.id, share);
    expect(paid.status).toBe(200);
    expect((paid.body as Order).payment.status).toBe('paid');
  });

  it('records the refund when the restaurant cancels an order that was paid', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const placed = await place(atFive);
    await collect(placed.id, { method: 'upi' });
    const res = await call(
      'POST',
      `admin/branches/blr-indiranagar/orders/${placed.id}/cancel`,
      { reason: 'kitchenIssue' },
      admin,
    );
    const cancelled = res.body as Order;
    expect(cancelled.payment.transactions?.map((t) => [t.kind, t.amount, t.reason])).toEqual([
      ['payment', placed.total, undefined],
      ['refund', placed.total, 'cancelled'],
    ]);
    // A cancelled order has nothing more to refund.
    expect((await refund(placed.id, { amount: 1, reason: 'other' })).status).toBe(409);
  });
});

describe('requests close with what settles them (mock, API ADR-116)', () => {
  const askBill = (session: GuestSession, scope: 'mine' | 'table') =>
    call('POST', 'service-requests', { sessionId: session.id, kind: 'bill', scope });
  const open = async (table: number) =>
    (await floor()).requests.filter((r) => r.table === table).map((r) => r.kind);
  const pay = (path: string, body: object) =>
    call('POST', `admin/branches/blr-indiranagar/${path}`, body, admin);

  it("the guest's own request with their bill, the table's once every bill is paid", async () => {
    const [asha, ravi] = [
      await guest('blr-indiranagar', { mode: 'dineIn', table: 5 }),
      await guest('blr-indiranagar', { mode: 'dineIn', table: 5 }),
    ];
    const [first, second] = [await place(asha), await place(ravi)];
    await askBill(asha, 'mine');
    await askBill(ravi, 'table');
    await callWaiter(asha);
    expect(await open(5)).toHaveLength(3);
    await pay(`orders/${first.id}/payment`, { method: 'cash', amount: 1 });
    expect(await open(5)).toHaveLength(3);
    await pay(`orders/${first.id}/payment`, { method: 'cash' });
    expect((await open(5)).sort()).toEqual(['bill', 'waiter']);
    await pay(`orders/${second.id}/payment`, { method: 'cash' });
    // A waiter call isn't a bill: only freeing the table closes it.
    expect(await open(5)).toEqual(['waiter']);
    await call('POST', 'admin/branches/blr-indiranagar/tables/5/free', undefined, admin);
    expect(await open(5)).toEqual([]);
  });

  it("answers a table's payment sent again with the bills it paid", async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    const order = await place(atFive);
    const body = { method: 'cash', orders: [order.id], entryId: 'form-1' };
    const [first, again] = [
      await pay('tables/5/payment', body),
      await pay('tables/5/payment', body),
    ];
    expect([first.status, again.status]).toEqual([200, 200]);
    const [paid] = (again.body as { orders: Order[] }).orders;
    expect(paid?.id).toBe(order.id);
    expect(paid?.payment.transactions).toHaveLength(1);
    expect((await pay('tables/5/payment', { method: 'cash' })).status).toBe(409);
  });
});

describe('POST /admin/branches/:branchId/tables/:table/free (mock)', () => {
  const free = (table: number | string, headers = admin) =>
    call('POST', `admin/branches/blr-indiranagar/tables/${table}/free`, undefined, headers);
  const tableFive = async () =>
    (await call('GET', 'admin/branches/blr-indiranagar/tables/5', undefined, admin))
      .body as TableDetailResponse;

  it('frees a table once paid: available, its earlier orders left out, until the next order', async () => {
    const atFive = await guest('blr-indiranagar', { mode: 'dineIn', table: 5 });
    await place(atFive);
    await callWaiter(atFive);
    expect(await tableFive()).toMatchObject({ status: 'needsWaiter', freed: false, orderCount: 1 });

    now += MINUTE_MS;
    // Still owing: collect the bill first.
    const refused = await free(5);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: 'bill_open' });
    await call(
      'POST',
      'admin/branches/blr-indiranagar/tables/5/payment',
      { method: 'cash' },
      admin,
    );
    const res = await free(5);
    expect(res.status).toBe(200);
    // Waiting to be cleaned first (the branch's Clean tables, on by default).
    expect(res.body as TableDetailResponse).toMatchObject({
      status: 'cleaning',
      freed: true,
      orderCount: 0,
      due: 0,
      orders: [],
      requests: [],
    });
    const plan = (await call('GET', 'admin/branches/blr-indiranagar/tables', undefined, admin))
      .body as FloorPlanResponse;
    expect(plan.floors[0]!.tables.find((t) => t.table === 5)).toMatchObject({
      status: 'cleaning',
      freed: true,
    });

    // New guests order before it's cleaned: served all the same, only the new order counts.
    now += MINUTE_MS;
    const next = await place(await guest('blr-indiranagar', { mode: 'dineIn', table: 5 }));
    expect(await tableFive()).toMatchObject({
      status: 'ordering',
      freed: false,
      orderCount: 1,
      orders: [expect.objectContaining({ id: next.id })],
    });
  });

  it('carries the flag in the floor data, and needs a known table and a session', async () => {
    const plan = (await call('GET', 'admin/branches/blr-indiranagar/tables', undefined, admin))
      .body as FloorPlanResponse;
    expect(plan.floors.flatMap((f) => f.tables).every((t) => t.freed === false)).toBe(true);
    expect((await free(99)).status).toBe(404);
    expect((await free(5, {})).status).toBe(401);
  });
});
