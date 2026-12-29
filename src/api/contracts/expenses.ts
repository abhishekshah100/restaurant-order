import type { Price } from '@/types/menu';

/* ---------- Expenses (Admin › Expenses, `expenses.manage`; the server's only) ---------- */

/**
 * How an expense was paid: from the branch's cash drawer (only with the cash register; it must be
 * open), in other cash, by bank transfer or cheque, by card, or from a mobile wallet or QR.
 */
export type ExpenseMethod = 'drawer' | 'cash' | 'bank' | 'card' | 'wallet';

/** Rent, electricity, salaries…: the restaurant's own list, shared by its branches. */
export interface ExpenseCategory {
  id: string;
  name: string;
  /** Not offered for new expenses (those it has keep it). */
  hidden: boolean;
}

/** GET /admin/branches/:branchId/expenses/categories */
export interface ExpenseCategoriesResponse {
  categories: ExpenseCategory[];
}

interface ExpenseStamp {
  at: string;
  by?: string;
}

export interface Expense {
  id: string;
  /** The branch's calendar day it counts on. */
  day: string;
  category: { id: string; name: string };
  /** What was paid, tax in it. */
  amount: Price;
  /** The VAT or GST in it. */
  tax?: Price;
  method: ExpenseMethod;
  paidTo?: string;
  billNumber?: string;
  note?: string;
  /** The bill's photo (GET …/expenses/proofs/:key). */
  photo?: string;
  /** It had one, deleted after the restaurant's time for keeping them. */
  photoRemoved?: true;
  added: ExpenseStamp;
  /** The last correction. */
  edited?: ExpenseStamp;
  /** Cancelled: kept, and left out of every sum. */
  cancelled?: ExpenseStamp & { reason: string };
  /** Paid from a drawer closed since: its amount and way can't change any more. */
  drawerClosed?: true;
}

export interface ExpensesFilter {
  from: string;
  to: string;
  category?: string;
  method?: ExpenseMethod;
  cursor?: string;
  /** Up to 5000. */
  limit?: number;
}

/** GET /admin/branches/:branchId/expenses (a year at a time at most) */
export interface ExpensesResponse {
  from: string;
  to: string;
  /** Every expense asked for (not only this page's), cancelled ones left out. */
  total: { count: number; amount: Price; tax: Price };
  /** Most spent first. */
  byCategory: { id: string; name: string; count: number; amount: Price }[];
  byMethod: { method: ExpenseMethod; count: number; amount: Price }[];
  /** The latest day first, cancelled ones too. */
  expenses: Expense[];
  /** `cursor` for the next page; absent on the last. */
  next?: string;
}

/**
 * PATCH …/expenses/:id: the expense as it should be, whole (what's left out is emptied). 409
 * `drawer_closed` (amount or way, after its drawer closed), `expense_cancelled`, `register_closed`.
 */
export interface EditExpenseRequest {
  day: string;
  categoryId: string;
  amount: Price;
  tax?: Price;
  method: ExpenseMethod;
  paidTo?: string;
  billNumber?: string;
  note?: string;
  photo?: string;
}

/**
 * POST …/expenses. `entryId` is made up by the form: sent again, the same expense answers (409
 * `entry_changed` if it was changed meanwhile). 409 `register_closed` from a drawer not open.
 */
export interface AddExpenseRequest extends EditExpenseRequest {
  entryId: string;
}

/**
 * GET …/expenses/from-drawer (`cash.manage`): what cash taken out of the drawer can be for, the
 * ones it pays for most first. Kitchen food is counted by `stock` (recorded as cash taken out) or,
 * without it, as an `expense`.
 */
export interface DrawerExpenseOptions {
  categories: { id: string; name: string }[];
  food: 'stock' | 'expense';
}

/**
 * POST …/expenses/from-drawer (`cash.manage`): bought today with cash from the open drawer, for a
 * category or `food` (backend ADR-122). 409 `register_closed`, `entry_changed`.
 */
export interface DrawerExpenseRequest {
  entryId: string;
  amount: Price;
  categoryId?: string;
  food?: true;
  paidTo?: string;
  note?: string;
}
