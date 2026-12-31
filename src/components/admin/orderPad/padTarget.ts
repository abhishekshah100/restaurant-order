import type { Order, OrderRound } from '@/types/order';
import type { PhoneMode } from '@/lib/orderPad';

/**
 * What the pad is for: a new order at the table, more items on one of its orders, or changing
 * the items of an order's round (the kitchen hasn't finished it).
 */
export type PadTarget =
  /** A new bill at the table; `guest` fills in the name (a new order for the same guest). */
  | { kind: 'new'; table: number; guest?: string }
  | {
      kind: 'add';
      table: number;
      /** Its rounds (or items) give "Same again". */
      order: Pick<Order, 'id' | 'customerName'> & Partial<Pick<Order, 'rounds' | 'items'>>;
    }
  | {
      kind: 'edit';
      /** A table order's table; none on a phone order. */
      table?: number;
      /** A phone order's mode, and a delivery's area (its fee and minimum follow it). */
      mode?: PhoneMode;
      area?: string;
      /**
       * Its discounts show on the pad: a dish's stays with its plates, the bill's comes off after.
       * A counter sale has no minimum.
       */
      order: Pick<Order, 'id' | 'customerName'> &
        Partial<Pick<Order, 'discounts' | 'promoCode' | 'counter'>>;
      round: Pick<OrderRound, 'number' | 'items' | 'kitchenNote'>;
    }
  /** A customer called: takeaway or delivery, no table. */
  | { kind: 'phone'; mode: PhoneMode }
  /** A customer at the counter: one sale after another, each paid as it's saved. */
  | { kind: 'counter' };
