import type { InventoryUnit } from './inventory';

/*
 * Purchasing (backend only; restaurant-backend › src/modules/purchasing/purchasing.types.ts).
 * Numbers are numbers (the app writes PO-0001), money in major units before tax, quantities in
 * packs. Prices only for staff who buy, approve, manage stock or see reports.
 */

export type PoStatus =
  'draft' | 'approved' | 'sent' | 'partly_received' | 'received' | 'cancelled' | 'closed';
export type ReturnReason = 'damaged' | 'wrong_item' | 'expired' | 'excess' | 'other';

export interface PackView {
  name: string;
  size: number;
  unit: InventoryUnit;
}

export interface SupplierItemView {
  ingredientId: string;
  name: string;
  pack: PackView;
  price?: number;
  supplierCode?: string;
  preferred: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  paymentTermsDays?: number;
  notes?: string;
  items: SupplierItemView[];
  openOrders: number;
}

export interface SuppliersResponse {
  suppliers: Supplier[];
}

interface OrderLineView {
  id: string;
  ingredientId: string;
  name: string;
  pack: PackView;
  quantity: number;
  received: number;
  price?: number;
  taxRate: number;
  total?: number;
}

export interface PurchaseOrder {
  id: string;
  number: number;
  supplier: { id: string; name: string; phone?: string; email?: string };
  status: PoStatus;
  expectedOn?: string;
  note?: string;
  createdAt: string;
  createdBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  sentAt?: string;
  endedAt?: string;
  total?: number;
  tax?: number;
  needsApproval: boolean;
  lines: OrderLineView[];
}

export interface PurchasingSettings {
  /**
   * Orders above this (before tax) need approval; 0: every one; null: approval is off (the
   * default). Only for staff who see prices.
   */
  approvalLimit?: number | null;
  priceAlert: number;
  /** Deliveries from this day are bills to pay; absent while the branch doesn't track them. */
  paymentsFrom?: string;
}

export interface PurchaseOrdersResponse extends PurchasingSettings {
  orders: PurchaseOrder[];
}

interface ReceiptLineView {
  id: string;
  orderLineId?: string;
  ingredientId: string;
  name: string;
  pack: PackView;
  quantity: number;
  rejected: number;
  rejectReason?: string;
  returned: number;
  price?: number;
  expectedPrice?: number;
  taxRate: number;
  /** Far above the expected price, and nobody has accepted it. */
  flagged?: boolean;
  /** That far above, and accepted: when, and by whom. */
  accepted?: { at: string; by?: string };
  pricePending: boolean;
  /** Items that track expiry: the batch's last good day and the supplier's code. */
  expiresOn?: string;
  lot?: string;
}

export interface Receipt {
  id: string;
  number: number;
  supplier: { id: string; name: string };
  order?: { id: string; number: number };
  invoiceNumber?: string;
  invoiceDate?: string;
  proofKey?: string;
  note?: string;
  receivedAt: string;
  receivedBy?: string;
  total?: number;
  tax?: number;
  /** What its paper says in all (tax, transport, rounding), when someone typed it. */
  billTotal?: number;
  /** The day to pay it by. */
  dueOn?: string;
  lines: ReceiptLineView[];
}

export interface ReceiptsResponse {
  receipts: Receipt[];
}

export interface PurchaseReturn {
  id: string;
  number: number;
  supplier: { id: string; name: string };
  receipt: { id: string; number: number };
  note?: string;
  at: string;
  by?: string;
  total?: number;
  tax?: number;
  lines: {
    receiptLineId: string;
    name: string;
    pack: PackView;
    quantity: number;
    reason: ReturnReason;
    value?: number;
  }[];
}

export interface ReturnsResponse {
  returns: PurchaseReturn[];
}

export interface PriceChange {
  receiptId: string;
  receiptNumber: number;
  receivedAt: string;
  supplier: string;
  lineId: string;
  name: string;
  pack: PackView;
  price: number;
  expectedPrice?: number;
  flagged: boolean;
  pricePending: boolean;
}

export interface PriceChangesResponse {
  changes: PriceChange[];
}

/* ---------- Requests ---------- */

/** How a line counts: one of the ingredient's packs, or a unit of its measure. */
interface PackInputs {
  packId?: string;
  unit?: InventoryUnit;
}

/** `POST …/suppliers/:id/copy`: per branch, the supplier there and how many items were added. */
export interface SupplierCopyResult {
  copied: { branchId: string; supplierId: string; merged: boolean; items: number }[];
}

export interface SupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  paymentTermsDays?: number;
  notes?: string;
}

export interface SupplierItemInput extends PackInputs {
  ingredientId: string;
  /** Not changed in the form: the server keeps the pack it has (409 supplier_item_gone). */
  keepPack?: true;
  /** Left out with `keepPack`, the price stays too. */
  price?: number;
  supplierCode?: string;
  preferred?: boolean;
}

export interface OrderLineInput extends PackInputs {
  ingredientId: string;
  quantity: number;
  price?: number;
  taxRate?: number;
}

export interface OrderInput {
  /** Made up by the form: sent again, the same order answers. New orders only. */
  entryId?: string;
  supplierId: string;
  expectedOn?: string;
  note?: string;
  lines: OrderLineInput[];
}

export interface ReceiptLineInput extends PackInputs {
  orderLineId?: string;
  ingredientId?: string;
  quantity: number;
  /** Items that track expiry: the batch's last good day, and the supplier's code. */
  expiresOn?: string;
  lot?: string;
  rejected?: number;
  rejectReason?: string;
  price?: number;
  taxRate?: number;
}

export interface ReceiptInput {
  entryId: string;
  supplierId: string;
  orderId?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  proofKey?: string;
  note?: string;
  /** Only from staff who see prices. */
  billTotal?: number;
  /** Left out: from the supplier's days to pay. */
  dueOn?: string;
  lines: ReceiptLineInput[];
}

export interface ReturnInput {
  entryId: string;
  receiptId: string;
  note?: string;
  lines: { receiptLineId: string; quantity: number; reason: ReturnReason }[];
}

/* ---------- Supplier bills and payments (`purchase.pay`; tax in every amount) ---------- */

/** From the branch's cash drawer, in other cash, by bank transfer or cheque, by card, or wallet. */
export type SupplierPaymentMethod = 'drawer' | 'cash' | 'bank' | 'card' | 'wallet';

interface Stamp {
  at: string;
  by?: string;
}

export interface SupplierBalance {
  id: string;
  name: string;
  phone?: string;
  /** No longer a supplier here, but money is still open between them. */
  removed?: true;
  owed: number;
  /** Paid beyond everything owed: they hold it. */
  credit: number;
  overdue: number;
  /** Due in the next 7 days. */
  dueSoon: number;
  nextDue?: string;
  openBills: number;
  /** Deliveries whose prices are still a guess and no bill total was typed. */
  unconfirmed: number;
  /** In the days asked for (less what went back), and paid in them. */
  bought: number;
  paid: number;
}

/** GET …/purchasing/payments?from=&to= */
export interface PayablesResponse {
  /** Absent until the branch tracks payments (then there are no suppliers here either). */
  startedOn?: string;
  /** No payment yet: the first day can still move. */
  canMoveStart?: true;
  from: string;
  to: string;
  total: Record<'owed' | 'credit' | 'overdue' | 'dueSoon' | 'bought' | 'paid', number>;
  suppliers: SupplierBalance[];
}

/** A delivery as the bill it came with. */
export interface SupplierBill {
  id: string;
  number: number;
  invoiceNumber?: string;
  invoiceDate?: string;
  receivedAt: string;
  dueOn?: string;
  /** As its paper says (`typed`), else its items with their tax. */
  amount: number;
  typed: boolean;
  unconfirmed?: true;
  returned: number;
  /** Still to pay. */
  due: number;
  overdue?: true;
}

export interface SupplierPayment {
  id: string;
  day: string;
  amount: number;
  method: SupplierPaymentMethod;
  reference?: string;
  note?: string;
  supplier: { id: string; name: string };
  bills: { id: string; number: number; invoiceNumber?: string; amount: number }[];
  added: Stamp;
  cancelled?: Stamp & { reason: string };
  drawerClosed?: true;
}

export interface SupplierReturnCredit {
  id: string;
  number: number;
  receiptNumber: number;
  at: string;
  credit: number;
  /** The supplier's own figure, not the items'. */
  typed: boolean;
}

export type AccountEntry =
  | ({ kind: 'bill' } & SupplierBill)
  | ({ kind: 'return' } & SupplierReturnCredit)
  | ({ kind: 'payment' } & SupplierPayment);

/** GET …/purchasing/suppliers/:id/account?before= (409 payments_off) */
export interface SupplierAccount {
  startedOn: string;
  supplier: {
    id: string;
    name: string;
    phone?: string;
    paymentTermsDays?: number;
    removed?: true;
  };
  owed: number;
  credit: number;
  overdue: number;
  /** Owed from before the first day, and what's left of it. */
  opening: { amount: number; due: number };
  /** Still open, oldest first. */
  bills: SupplierBill[];
  history: AccountEntry[];
  /** `before` for older entries. */
  next?: string;
}

/** GET …/purchasing/payments/history?from=&to= (cancelled ones too) */
export interface SupplierPaymentsResponse {
  from: string;
  to: string;
  payments: SupplierPayment[];
}

/**
 * POST …/purchasing/suppliers/:id/payments. No `bills` and no `opening`: it pays whatever is
 * owed, oldest first. 409 payment_exceeds (`owed`) when it's more than they need, unless
 * `advance`; 409 register_closed from a drawer not open.
 */
export interface SupplierPaymentInput {
  entryId: string;
  day: string;
  amount: number;
  method: SupplierPaymentMethod;
  reference?: string;
  note?: string;
  bills?: string[];
  opening?: boolean;
  advance?: boolean;
}

/** PATCH …/purchasing/receipts/:id/bill (null empties it: the total is its items' again). */
export interface BillInput {
  total?: number | null;
  dueOn?: string | null;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
}
