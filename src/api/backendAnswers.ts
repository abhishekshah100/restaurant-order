import { answerKind, type AnswerKind } from './adaptedRoutes';
import type { ApiRequest } from './client';
import { toAppOrders, type BackendOrder } from './orderAdapter';
import { matchPath } from './paths';
import { isObject } from '@/lib/isObject';

/*
 * The backend's answers that differ from the contract's shapes (restaurant-backend ›
 * docs/architecture.md › Orders and payments), made into them, so screens, hooks and mutations
 * read one shape whichever server answered. Orders are the reason: the backend sends data, the
 * app words it (api/orderAdapter). Which routes: api/adaptedRoutes; the others pass through.
 */

type Adapt = (data: unknown, sessionToken: string | undefined) => Promise<unknown>;

const orderOf: Adapt = async (data, token) => (await toAppOrders([data as BackendOrder], token))[0];

/** An order just placed, or (`alreadyPlaced`) by an earlier request with the same key. */
const placedOrder: Adapt = async (data, token) => {
  const { alreadyPlaced } = data as { alreadyPlaced?: true };
  return {
    ...((await orderOf(data, token)) as object),
    ...(alreadyPlaced ? { alreadyPlaced } : {}),
  };
};

/** An order with a round just added, or (`alreadyAdded`) the one an earlier request added. */
const addedRound: Adapt = async (data, token) => {
  const { alreadyAdded } = data as { alreadyAdded?: number };
  return {
    ...((await orderOf(data, token)) as object),
    ...(alreadyAdded !== undefined ? { alreadyAdded } : {}),
  };
};

/** `{ orders: [...] }` (with whatever else the answer carries). */
const ordersIn: Adapt = async (data, token) => {
  const answer = data as { orders: BackendOrder[] };
  return { ...answer, orders: await toAppOrders(answer.orders, token) };
};

/** `{ order, refunded }`. */
const changeOf: Adapt = async (data, token) => {
  const answer = data as { order: BackendOrder };
  return { ...answer, order: await orderOf(answer.order, token) };
};

/**
 * A service request as staff see it: the backend never shows them a guest's token (the contract
 * has one on every request; the staff screens don't read it).
 */
const forStaff = <T>(request: T) => ({ ...request, sessionId: '' });

const requestOf: Adapt = (data) => {
  const answer = data as { request: object };
  return Promise.resolve({ ...answer, request: forStaff(answer.request) });
};

const serviceBoard: Adapt = (data) => {
  const board = data as { requests: object[]; doneRequests: object[] };
  return Promise.resolve({
    ...board,
    requests: board.requests.map(forStaff),
    doneRequests: board.doneRequests.map(forStaff),
  });
};

const tableDetail: Adapt = async (data, token) => {
  const table = data as { orders: BackendOrder[]; requests: object[] };
  return {
    ...table,
    orders: await toAppOrders(table.orders, token),
    requests: table.requests.map(forStaff),
  };
};

const ADAPTERS: Record<AnswerKind, Adapt> = {
  order: orderOf,
  placedOrder,
  addedRound,
  orders: ordersIn,
  change: changeOf,
  table: tableDetail,
  serviceBoard,
  request: requestOf,
};

/** The guest's session a request was made with: in its body, its path (`sessions/:id/…`) or `?sessionId=`. */
function sessionTokenOf({ path, body }: ApiRequest): string | undefined {
  if (isObject(body) && typeof body.sessionId === 'string') return body.sessionId;
  const inPath = matchPath('sessions/:id/orders', path);
  if (inPath) return inPath.id;
  const query = path.split('?')[1];
  return query ? (new URLSearchParams(query).get('sessionId') ?? undefined) : undefined;
}

/** The backend's answer to a request, in the contract's shape. */
export async function adaptBackendAnswer<T>(request: ApiRequest, data: T): Promise<T> {
  const kind = answerKind(request);
  if (!kind || data === undefined) return data;
  return (await ADAPTERS[kind](data, sessionTokenOf(request))) as T;
}
