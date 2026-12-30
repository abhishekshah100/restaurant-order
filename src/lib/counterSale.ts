import type { CounterSalePayment, CounterSaleRequest } from '@/api/contracts';
import type { CartLine } from '@/types/cart';
import type { Dish, Price } from '@/types/menu';
import type { Order } from '@/types/order';
import type { AppliedOffer } from '@/types/promotion';
import { shortVariant, unitPrice } from './cartLine';
import { padRequest, type PadLines } from './orderPad';
import { orderCharges } from './orders';
import type { Bill } from './pricing';
import { toOrderDiscounts } from './promotions';
import { lineVeg } from './vegMarks';

/*
 * A sale at the counter (API ADR-132), pure: the pad's lines at the menu's prices now, the bill
 * as the payment form reads one (before there's an order), the request they become, and what was
 * taken once it's saved.
 */

type Menu = { getDish(slug: string): Dish | undefined };

/**
 * The lines at the menu's prices now. Other orders are priced by the server as they're sent; a
 * counter sale is paid at the amount on this screen, so a price changed since a dish was picked
 * has to show on it.
 */
export const pricedNow = (lines: PadLines, menu: Menu): CartLine[] =>
  lines.map((line) => {
    const dish = menu.getDish(line.dishSlug);
    return dish ? { ...line, unitPrice: unitPrice(dish, line) } : line;
  });

/** A sale on the pad: what the payment form shows of it. */
export interface CounterBill {
  branchId: string;
  customerName: string;
  /** The lines with the offer on each, as the bill was worked out from them. */
  lines: readonly (CartLine & { offer?: AppliedOffer })[];
  bill: Bill;
  /** What it comes to: the bill's total, or what the server said it is. */
  total: Price;
  /** ISO timestamp. */
  at: string;
}

/** The sale as an order still to pay, for the payment form (it isn't saved: it has no number). */
export function counterDraft(
  { branchId, customerName, lines, bill, total, at }: CounterBill,
  menu: Menu,
  minorUnit: number,
): Order {
  return {
    id: '',
    branchId,
    mode: 'takeaway',
    counter: true,
    customerName,
    placedBy: 'other',
    placedAt: at,
    status: 'received',
    items: lines.flatMap(({ offer, ...line }) => {
      const dish = menu.getDish(line.dishSlug);
      if (!dish) return [];
      const variant = shortVariant(dish, line);
      return [
        {
          dishSlug: dish.slug,
          name: dish.name,
          veg: lineVeg(dish, line.variantId),
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          details: [],
          ...(variant ? { variant } : {}),
          ...(offer ? { offer } : {}),
        },
      ];
    }),
    itemTotal: bill.itemTotal,
    charges: orderCharges(bill),
    discounts: toOrderDiscounts(bill.discounts, minorUnit),
    total,
    payment: { method: 'pickup', status: 'unpaid' },
    timeline: [],
  };
}

/** POST …/orders/counter's body from the pad. */
export function counterRequest(
  lines: PadLines,
  {
    customerName,
    kitchenNote,
    idempotencyKey,
    payment,
    giveNow,
    printHere,
  }: {
    customerName: string;
    kitchenNote: string;
    idempotencyKey: string;
    /** None: saved unpaid (or it costs nothing). */
    payment?: CounterSalePayment | undefined;
    /** The customer takes it at once: nothing for the kitchen, so no note or tickets for it. */
    giveNow: boolean;
    printHere: boolean;
  },
): CounterSaleRequest {
  const note = giveNow ? '' : kitchenNote.trim();
  return {
    customerName,
    ...(note ? { kitchenNote: note } : {}),
    lines: padRequest(lines),
    idempotencyKey,
    ...(payment ? { payment } : {}),
    ...(giveNow ? { giveNow: true as const } : {}),
    ...(printHere && !giveNow ? { printHere: true } : {}),
  };
}

/** How a sale ended: the pad says so on its strip and starts the next one. */
export type CounterResult =
  /** Saved: paid (`change`: cash to give back), or still to pay. */
  | { kind: 'sold'; order: Order; change: Price }
  /**
   * An earlier try, whose answer never came, had already been saved with other dishes or another
   * payment: that one stands (its code and token, and what was taken for it).
   */
  | { kind: 'already'; order: string; token?: number; taken: Price };

/** What was taken for an order so far (tips aside), without what was left off the bill. */
export const takenFor = ({ payment }: Pick<Order, 'payment'>): Price =>
  (payment.transactions ?? [])
    .filter((entry) => entry.kind === 'payment')
    .reduce((sum, entry) => sum + entry.amount, 0);
