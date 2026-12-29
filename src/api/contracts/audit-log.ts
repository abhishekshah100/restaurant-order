/* ---------- The audit log (Admin › Audit log, `audit.view`; the server's only) ---------- */

/** Everything the log records (restaurant-backend › audit.types.ts › AUDIT_ACTIONS). */
type AuditAction =
  | 'order.cancelled'
  | 'order.roundCancelled'
  | 'order.roundChanged'
  | 'order.itemUnavailable'
  | 'order.refunded'
  | 'order.refundReceived'
  | 'order.discountGiven'
  | 'order.discountRemoved'
  | 'bill.waived'
  /** A payment in person recorded the wrong way, fixed (`transaction`, `from`, `to`, `amount`; ADR-073). */
  | 'order.paymentFixed'
  | 'table.freed'
  | 'table.moved'
  | 'table.qrShown'
  | 'table.qrRenewed'
  | 'invoice.issued'
  | 'invoice.creditNoteIssued'
  | 'invoice.printed'
  | 'order.buyerSet'
  | 'order.buyerCleared'
  | 'cash.opened'
  | 'cash.moved'
  | 'cash.reversed'
  | 'cash.edited'
  | 'cash.floatEdited'
  | 'cash.closed'
  /** A closing count that didn't match, refused (`expected`, `counted`, `difference`, `methods?`). */
  | 'cash.countDiffered'
  | 'cash.checked'
  | 'cash.signedOff'
  | 'cash.limitChanged'
  | 'expense.added'
  | 'expense.changed'
  | 'expense.cancelled'
  | 'supplier.paymentsStarted'
  | 'supplier.openingChanged'
  | 'supplier.paid'
  | 'supplier.paymentCancelled'
  | 'supplier.billChanged'
  | 'supplier.creditChanged'
  | 'menu.priceChanged'
  /** Many prices at once (`count`, `changes`: dish, size?, before, after). */
  | 'menu.pricesChanged'
  | 'menu.availabilityChanged'
  | 'menu.dishRemoved'
  | 'settings.changed'
  /** A promo code (`code`, its rules `before` and `after`; ADR-090). */
  | 'promo.added'
  | 'promo.changed'
  | 'promo.removed'
  /** The restaurant's own privacy notice or terms saved (`doc`; `own` false: back to Restova's). */
  | 'legal.changed'
  /** The system deleted proof photos past the restaurant's time for keeping them (`count`, `days`). */
  | 'proofs.deleted'
  | 'staff.added'
  | 'staff.changed'
  | 'staff.removed'
  | 'staff.restored'
  | 'staff.passwordReset'
  | 'role.created'
  | 'role.changed'
  | 'role.removed'
  | 'session.signedIn'
  | 'session.signedOut'
  | 'session.pinSet'
  | 'session.pinRemoved'
  | 'session.pinBlocked';

/** The log's areas, as the page filters them. */
export type AuditArea =
  | 'orders'
  | 'tables'
  | 'invoices'
  | 'cash'
  | 'expenses'
  | 'suppliers'
  | 'menu'
  | 'settings'
  | 'staff';

/** One entry: who did what to what, when, why; `details` as the action recorded them (major units). */
export interface AuditEvent {
  id: string;
  at: string;
  /** Who, with the roles they held there then; none: the system did it. */
  by: { id: string; name: string; roles?: string[] } | null;
  action: AuditAction;
  target?: {
    type:
      | 'order'
      | 'invoice'
      | 'table'
      | 'cashSession'
      | 'cashDay'
      | 'expense'
      | 'supplier'
      | 'dish'
      | 'promo'
      | 'branch'
      | 'staff'
      | 'role';
    id: string;
  };
  reason?: string;
  details?: Record<string, unknown>;
}

/** GET /admin/branches/:branchId/audit?from&to&area&staffId&before */
export interface AuditLogResponse {
  from: string;
  to: string;
  /** Newest first, 100 at a time. */
  events: AuditEvent[];
  /** `before` for the next (older) page; absent on the last. */
  next?: string;
  /** Everyone with an entry on these days: the staff filter's choices. */
  staff: { id: string; name: string }[];
}

export interface AuditQuery {
  from: string;
  to: string;
  area?: AuditArea;
  staffId?: string;
  before?: string;
}
