import type {
  BillInput,
  Receipt,
  SupplierAccount,
  SupplierBalance,
  SupplierPaymentInput,
  SupplierPaymentMethod,
} from '@/types/purchasing';
import { isDayKey, shiftDay } from './dayRange';
import { parseCost, quantityText } from './inventory';

/*
 * Supplier bills and payments (Purchases › Payments): the order suppliers are listed in, and the
 * forms as typed against what the API takes.
 */

/** The server's: a payment can be recorded, and the first day set, up to a year back. */
const DAYS_BACK = 365;

/** Money added up without floating-point crumbs. */
const sum = (amounts: readonly number[]): number =>
  Math.round(amounts.reduce((total, n) => total + n, 0) * 100) / 100;

export const firstPaymentsDay = (today: string): string => shiftDay(today, -DAYS_BACK);

/** Late first, then by the next day to pay, then what's owed with no day, then nothing to pay. */
export function bySupplierUrgency(suppliers: readonly SupplierBalance[]): SupplierBalance[] {
  const rank = (s: SupplierBalance) =>
    s.overdue > 0 ? 0 : s.owed > 0 && s.nextDue ? 1 : s.owed > 0 ? 2 : s.credit > 0 ? 3 : 4;
  return [...suppliers].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.nextDue ?? '').localeCompare(b.nextDue ?? '') ||
      b.owed - a.owed ||
      a.name.localeCompare(b.name),
  );
}

/** Suppliers to pay now or within a week. */
export const suppliersToPay = (suppliers: readonly SupplierBalance[]): SupplierBalance[] =>
  bySupplierUrgency(suppliers.filter((s) => s.overdue > 0 || s.dueSoon > 0));

/* ---------- A payment ---------- */

export interface PaymentDraft {
  amount: string;
  method: SupplierPaymentMethod | null;
  day: string;
  reference: string;
  note: string;
  /** The bills ticked, and what was owed from before; none: whatever is owed, oldest first. */
  bills: string[];
  opening: boolean;
  /** More than what it's for is meant. */
  advance: boolean;
}

export const paymentDraft = (today: string): PaymentDraft => ({
  amount: '',
  method: null,
  day: today,
  reference: '',
  note: '',
  bills: [],
  opening: false,
  advance: false,
});

type Owing = Pick<SupplierAccount, 'owed' | 'opening' | 'bills'>;

/** What the payment is for: what's ticked, else everything owed. */
export function paymentTarget(
  account: Owing,
  { bills, opening }: Pick<PaymentDraft, 'bills' | 'opening'>,
): number {
  if (bills.length === 0 && !opening) return account.owed;
  return sum([
    opening ? account.opening.due : 0,
    ...account.bills.filter((b) => bills.includes(b.id)).map((b) => b.due),
  ]);
}

/** How much more than that is typed (0: none). */
export const paymentExtra = (account: Owing, draft: PaymentDraft): number =>
  Math.max(0, sum([parseCost(draft.amount) ?? 0, -paymentTarget(account, draft)]));

/** A bill (or what was owed before) ticked or not; the amount follows what's ticked. */
export function ticked(account: Owing, draft: PaymentDraft, what: string | 'opening') {
  const next =
    what === 'opening'
      ? { ...draft, opening: !draft.opening }
      : {
          ...draft,
          bills: draft.bills.includes(what)
            ? draft.bills.filter((id) => id !== what)
            : [...draft.bills, what],
        };
  const none = next.bills.length === 0 && !next.opening;
  return { ...next, amount: none ? '' : quantityText(paymentTarget(account, next)) };
}

export type PaymentProblem = 'amount' | 'whole' | 'method' | 'day' | 'advance';

/**
 * What's wrong with each box, if anything. Cash from the drawer is whole, as it's counted; the
 * day is from when the branch started tracking; more than what's owed must be meant.
 */
export function paymentProblems(
  draft: PaymentDraft,
  account: Owing & Pick<SupplierAccount, 'startedOn'>,
  today: string,
): Partial<Record<'amount' | 'method' | 'day' | 'advance', PaymentProblem>> {
  const amount = parseCost(draft.amount);
  const problems: ReturnType<typeof paymentProblems> = {};
  if (amount === null || amount <= 0) problems.amount = 'amount';
  else if (draft.method === 'drawer' && !Number.isInteger(amount)) problems.amount = 'whole';
  else if (paymentExtra(account, draft) > 0 && !draft.advance) problems.advance = 'advance';
  if (draft.method === null) problems.method = 'method';
  if (
    !isDayKey(draft.day) ||
    draft.day > today ||
    draft.day < account.startedOn ||
    draft.day < firstPaymentsDay(today)
  ) {
    problems.day = 'day';
  }
  return problems;
}

/** The request for a checked form. */
export function paymentInput(
  draft: PaymentDraft,
  account: Owing,
): Omit<SupplierPaymentInput, 'entryId'> | null {
  const amount = parseCost(draft.amount);
  if (amount === null || draft.method === null) return null;
  return {
    day: draft.day,
    amount,
    method: draft.method,
    ...(draft.reference.trim() ? { reference: draft.reference.trim() } : {}),
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    ...(draft.bills.length > 0 ? { bills: draft.bills } : {}),
    ...(draft.opening ? { opening: true } : {}),
    ...(draft.advance && paymentExtra(account, draft) > 0 ? { advance: true } : {}),
  };
}

/* ---------- A delivery's bill ---------- */

export interface BillDraft {
  total: string;
  dueOn: string;
  invoiceNumber: string;
  invoiceDate: string;
}

export const billDraft = (r: Receipt): BillDraft => ({
  total: r.billTotal === undefined ? '' : quantityText(r.billTotal),
  dueOn: r.dueOn ?? '',
  invoiceNumber: r.invoiceNumber ?? '',
  invoiceDate: r.invoiceDate ?? '',
});

export const billProblems = (draft: BillDraft): Partial<Record<'total', true>> =>
  draft.total.trim() && parseCost(draft.total) === null ? { total: true } : {};

/** Only what changed; an emptied box goes back to nothing (the total: to its items'). */
export function billInput(draft: BillDraft, receipt: Receipt): BillInput | null {
  const was = billDraft(receipt);
  const input: BillInput = {
    ...(draft.total.trim() !== was.total
      ? { total: draft.total.trim() ? parseCost(draft.total) : null }
      : {}),
    ...(draft.dueOn !== was.dueOn ? { dueOn: draft.dueOn || null } : {}),
    ...(draft.invoiceNumber.trim() !== was.invoiceNumber
      ? { invoiceNumber: draft.invoiceNumber.trim() || null }
      : {}),
    ...(draft.invoiceDate !== was.invoiceDate ? { invoiceDate: draft.invoiceDate || null } : {}),
  };
  return Object.keys(input).length > 0 ? input : null;
}
