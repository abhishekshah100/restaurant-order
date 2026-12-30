import type { ApiRequest, HttpMethod } from './client';
import { matchPath } from './paths';

/*
 * The backend's answers that are made into the contract's shapes, and into which. The code that
 * makes them (api/backendAnswers) is downloaded the first time one of these comes back, so the
 * list is kept apart from it: every other answer, a page's first ones above all, is used at once.
 */

export type AnswerKind =
  | 'order'
  | 'placedOrder'
  | 'addedRound'
  | 'orders'
  | 'change'
  | 'table'
  | 'serviceBoard'
  | 'request';

/** The first route that matches counts; null: that answer is in the contract's shape already. */
const ADAPTED_ROUTES: readonly (readonly [HttpMethod, string, AnswerKind | null])[] = [
  // The guest's orders.
  ['POST', 'orders', 'placedOrder'],
  ['GET', 'orders/:id', 'order'],
  ['POST', 'orders/:id/rounds', 'addedRound'],
  ['PATCH', 'orders/:id', 'change'],
  ['POST', 'orders/:id/cancel', 'change'],
  ['GET', 'sessions/:id/orders', 'orders'],
  ['GET', 'tables/:branchId/:table/orders', 'orders'],
  ['POST', 'payments/:id/simulate', 'orders'],
  // Staff: orders, the kitchen, payments in person.
  ['GET', 'admin/branches/:branchId/orders', 'orders'],
  // Before …/orders/:id, which "history" would match: its rows need nothing done.
  ['GET', 'admin/branches/:branchId/orders/history', null],
  ['GET', 'admin/branches/:branchId/orders/:id', 'order'],
  ['POST', 'admin/branches/:branchId/tables/:table/orders', 'order'],
  ['POST', 'admin/branches/:branchId/orders/phone', 'order'],
  ['POST', 'admin/branches/:branchId/orders/counter', 'order'],
  ['POST', 'admin/branches/:branchId/orders/:id/rounds', 'addedRound'],
  ['PATCH', 'admin/branches/:branchId/orders/:id/rounds/:round', 'change'],
  ['PATCH', 'admin/branches/:branchId/orders/:id/rounds/:round/status', 'order'],
  ['POST', 'admin/branches/:branchId/orders/:id/served', 'order'],
  ['POST', 'admin/branches/:branchId/orders/:id/payment', 'order'],
  ['POST', 'admin/branches/:branchId/orders/:id/cancel', 'order'],
  ['POST', 'admin/branches/:branchId/orders/:id/refund', 'order'],
  ['POST', 'admin/branches/:branchId/orders/:id/rounds/:round/cancel', 'change'],
  [
    'POST',
    'admin/branches/:branchId/orders/:id/rounds/:round/items/:position/unavailable',
    'change',
  ],
  ['POST', 'admin/branches/:branchId/orders/:id/unavailable', 'change'],
  ['POST', 'admin/branches/:branchId/tables/:table/payment', 'orders'],
  // Staff: the floor and requests.
  ['GET', 'admin/branches/:branchId/service', 'serviceBoard'],
  // Before …/tables/:table, which "qr-codes" and "waiters" would match: nothing to do.
  ['GET', 'admin/branches/:branchId/tables/qr-codes', null],
  ['GET', 'admin/branches/:branchId/tables/waiters', null],
  ['GET', 'admin/branches/:branchId/tables/:table', 'table'],
  ['POST', 'admin/branches/:branchId/tables/:table/free', 'table'],
  ['PATCH', 'admin/branches/:branchId/tables/:table/note', 'table'],
  ['POST', 'admin/service-requests/:id/acknowledge', 'request'],
  ['POST', 'admin/service-requests/:id/resolve', 'request'],
];

/** What this request's answer is made into; null: nothing, it's used as it comes. */
export function answerKind({
  method,
  path,
}: Pick<ApiRequest, 'method' | 'path'>): AnswerKind | null {
  const found = ADAPTED_ROUTES.find(
    ([routeMethod, pattern]) => routeMethod === method && matchPath(pattern, path) !== null,
  );
  return found?.[2] ?? null;
}
