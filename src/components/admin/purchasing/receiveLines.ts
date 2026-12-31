import type { useContent } from '@/api/hooks';
import { shiftDay, isDayKey } from '@/lib/dayRange';
import { measureInput, parseCost, parseQuantity } from '@/lib/inventory';
import type { Ingredient } from '@/types/inventory';
import type {
  PackView,
  PurchaseOrder,
  ReceiptLineInput,
  ReturnReason,
  SupplierItemView,
} from '@/types/purchasing';

/* A delivery's items while it's checked in: what came, what's wrong with it, what's sent. */

/** An item of the order: not checked yet, came as ordered, or something was different. */
type Check = 'open' | 'ok' | 'different';

export interface Line {
  key: number;
  /** Against an order: its line, and how much of it is still to come. */
  orderLineId?: string;
  expected?: number;
  ingredientId: string;
  name?: string;
  pack?: PackView;
  /** Bought without an order, not on the supplier's list: "pack:<id>", a unit, or "". */
  measure: string;
  check: Check;
  /** What came (when different, or bought without an order). */
  quantity: string;
  rejected: string;
  reason: ReturnReason | '';
  price: string;
  expectedPrice?: number;
  expires?: string;
  lot?: string;
}

let nextKey = 1;
/** Something bought that isn't on the supplier's list. */
export const extraLine = (ingredientId = ''): Line => ({
  key: nextKey++,
  ingredientId,
  measure: '',
  check: 'ok',
  quantity: '',
  rejected: '',
  reason: '',
  price: '',
});

/** An item of the supplier's list, bought without an order. */
export const listLine = (item: SupplierItemView, quantity: string): Line => ({
  ...extraLine(item.ingredientId),
  name: item.name,
  pack: item.pack,
  quantity,
  ...(item.price !== undefined ? { expectedPrice: item.price } : {}),
});

export const orderLines = (order: PurchaseOrder): Line[] =>
  order.lines
    .filter((l) => l.quantity - l.received > 0)
    .map((l) => ({
      key: nextKey++,
      orderLineId: l.id,
      expected: l.quantity - l.received,
      ingredientId: l.ingredientId,
      name: l.name,
      pack: l.pack,
      measure: '',
      // Ticked as ordered: most deliveries are, so it's pick the order, then Save.
      check: 'ok',
      quantity: '',
      rejected: '',
      reason: '',
      price: '',
      ...(l.price !== undefined ? { expectedPrice: l.price } : {}),
    }));

/** How much came: as ordered when ticked, else what was typed. */
export const cameOf = (l: Line) =>
  l.orderLineId && l.check === 'ok' ? (l.expected ?? 0) : (parseQuantity(l.quantity) ?? 0);

/** An item of the order counts once it's checked; one bought without an order, once some came. */
export const counted = (l: Line) => (l.orderLineId ? l.check !== 'open' : cameOf(l) > 0);

/** An item that tracks expiry: the date typed, else today + its shelf life ("" to type). */
export const expiresOf = (
  l: Line,
  ingredient: Ingredient | undefined,
  today: string,
): string | undefined => {
  const expiry = ingredient?.expiry;
  if (!expiry) return undefined;
  if (l.expires !== undefined) return l.expires;
  return expiry.shelfLifeDays ? shiftDay(today, expiry.shelfLifeDays) : '';
};

export type LineProblem = 'ingredient' | 'quantity' | 'rejected' | 'price' | 'expires';

/** What stops an item being saved, if anything. */
export function problemOf(
  l: Line,
  expires: string | undefined,
  prices: boolean,
): LineProblem | null {
  if (!counted(l)) return null;
  if (!l.ingredientId) return 'ingredient';
  const q = cameOf(l);
  if ((l.check === 'different' || !l.orderLineId) && parseQuantity(l.quantity) === null) {
    return 'quantity';
  }
  const r = l.rejected.trim() ? parseQuantity(l.rejected) : 0;
  if (r === null || r > q) return 'rejected';
  if (prices && l.price.trim() && parseCost(l.price) === null) return 'price';
  if (expires !== undefined && q - r > 0 && !isDayKey(expires)) return 'expires';
  return null;
}

/** An item as it's sent. */
export function lineInput(
  l: Line,
  expires: string | undefined,
  prices: boolean,
  t: ReturnType<typeof useContent<'common'>>,
): ReceiptLineInput {
  const rejected = l.rejected.trim() ? (parseQuantity(l.rejected) ?? 0) : 0;
  return {
    ...(l.orderLineId
      ? { orderLineId: l.orderLineId }
      : {
          ingredientId: l.ingredientId,
          ...measureInput(l.measure),
        }),
    quantity: cameOf(l),
    ...(rejected > 0
      ? {
          rejected,
          ...(l.reason ? { rejectReason: t(`adminPurchasing.returns.reasons.${l.reason}`) } : {}),
        }
      : {}),
    ...(prices && l.price.trim() ? { price: parseCost(l.price) ?? 0 } : {}),
    ...(expires ? { expiresOn: expires } : {}),
    ...(expires && l.lot?.trim() ? { lot: l.lot.trim() } : {}),
  };
}
