import type { OrderDetailsRequest, OrderLineRequest, PhoneOrderRequest } from '@/api/contracts';
import type { MobileRules } from '@/types/branch';
import type { CartLine, LineConfig } from '@/types/cart';
import type { DeliveryAddress, Order } from '@/types/order';
import { cleanAddress, validateAddress, type AddressError } from './addresses';
import { mobileError, type PhoneError } from './phone';
import type { Dish, Price } from '@/types/menu';
import { defaultConfig, lineKey, orderLine, unitPrice } from './cartLine';
import { groupsFor, normaliseConfig } from './options';

/*
 * The waiter's order pad, pure: the lines a waiter builds at the table (each a dish with its
 * choices and a quantity), what they come to, and the request they become. Lines are keyed like
 * the cart's (lib/cartLine), so the same dish with the same choices adds up.
 */

export type PadLines = readonly CartLine[];

/**
 * A dish the waiter has to make choices for (a spice level, a meal's parts…) before adding it.
 * Sizes alone aren't: a dish with one size adds in one tap, one with several shows a button per
 * size on its row (`sizeButtons`).
 */
export const hasChoices = (dish: Dish) =>
  (dish.variants ?? []).some((v) => groupsFor(dish, v.id).length > 0) ||
  groupsFor(dish, undefined).length > 0;

/** The sizes a dish shows as buttons on the pad's row: several sizes and nothing else to choose. */
export const sizeButtons = (dish: Dish) =>
  !hasChoices(dish) && (dish.variants?.length ?? 0) > 1 ? (dish.variants ?? []) : [];

/**
 * A size's name on its button: its first part ("Half" of "Half · 2 pcs"), or the whole name when
 * another size starts the same ("Veg · 6 pcs", "Veg · 10 pcs").
 */
export function sizeName(sizes: readonly { name: string }[], size: { name: string }): string {
  const short = (name: string) => name.split(' · ')[0] ?? name;
  const same = sizes.filter((s) => short(s.name) === short(size.name)).length;
  return same > 1 ? size.name : short(size.name);
}

/** Extras the waiter can add before adding a dish: add-ons, leave-outs, quick notes. */
export const hasExtras = (dish: Dish) =>
  Boolean(dish.addOns?.length || dish.removables?.length || dish.quickInstructions?.length);

/** The items "Same again" repeats: the order's last round that wasn't taken back. */
export function lastRoundItems(order: Pick<Order, 'rounds' | 'items'>): Order['items'] {
  const rounds = (order.rounds ?? []).filter((r) => r.status !== 'cancelled');
  if (order.rounds?.length) return rounds.at(-1)?.items ?? [];
  return order.items;
}

/** The lines with `quantity` more of this configuration (a new line if it's not there yet). */
export function addLine(lines: PadLines, dish: Dish, config: LineConfig, quantity = 1): CartLine[] {
  const key = lineKey(config);
  if (lines.some((l) => l.key === key)) {
    return lines.map((l) => (l.key === key ? { ...l, quantity: l.quantity + quantity } : l));
  }
  return [...lines, { ...config, key, quantity, unitPrice: unitPrice(dish, config) }];
}

/** The lines with this one at `quantity`; 0 takes it off. */
export function setQuantity(lines: PadLines, key: string, quantity: number): CartLine[] {
  return quantity > 0
    ? lines.map((l) => (l.key === key ? { ...l, quantity } : l))
    : lines.filter((l) => l.key !== key);
}

/** A dish as the pad adds it in one tap: its usual configuration, in this size if given. */
export const plainConfig = (dish: Dish, variantId?: string): LineConfig =>
  variantId === undefined
    ? defaultConfig(dish)
    : normaliseConfig(dish, { ...defaultConfig(dish), variantId });

/** The line of a dish added in one tap (one per dish, or per size). */
export const plainKey = (dish: Dish, variantId?: string) => lineKey(plainConfig(dish, variantId));

/** How many of a dish are on the pad, whatever was chosen. */
export const dishCount = (lines: PadLines, slug: string) =>
  lines.filter((l) => l.dishSlug === slug).reduce((n, l) => n + l.quantity, 0);

/** Items and their total at menu prices (the server applies offers and taxes). */
export function padTotals(lines: PadLines): { items: number; total: Price } {
  return lines.reduce(
    (sum, l) => ({ items: sum.items + l.quantity, total: sum.total + l.unitPrice * l.quantity }),
    { items: 0, total: 0 },
  );
}

/** The lines as the server takes them. */
export const padRequest = (lines: PadLines): OrderLineRequest[] => lines.map(orderLine);

/* ---------- Phone orders ---------- */

/** How a phone order reaches the customer. */
export type PhoneMode = 'takeaway' | 'delivery';

/** A phone order's details as staff fill them in. */
export interface PhoneDraft {
  name: string;
  /** The mobile number's digits, without the country code. */
  phone: string;
  /** The pickup slot chosen (ISO), or null for as soon as possible. */
  pickupAt: string | null;
  address: DeliveryAddress;
  /** Paid now (the payment opens next), or at pickup / cash to the rider. */
  paidNow: boolean;
}

export const emptyPhoneDraft = (): PhoneDraft => ({
  name: '',
  phone: '',
  pickupAt: null,
  address: { line: '', area: '', label: 'home' },
  paidNow: false,
});

/** What's missing or wrong before a phone order can be sent (the words live in content). */
export interface PhoneDraftErrors {
  name?: 'nameRequired';
  phone?: PhoneError;
  line?: AddressError;
  area?: AddressError;
  /** Takeaway with no pickup time left today. */
  pickup?: 'noPickup';
}

/**
 * The draft's problems: a name, a mobile number of the branch's country, and for delivery an
 * address in an area the branch serves; for takeaway, a pickup time (`pickupAt` as it will be
 * sent: undefined when none is left today).
 */
export function phoneDraftErrors(
  draft: PhoneDraft,
  mode: PhoneMode,
  rules: MobileRules,
  areas: readonly string[],
  pickupAt: string | null | undefined,
): PhoneDraftErrors {
  const phone = mobileError(draft.phone, rules);
  return {
    ...(draft.name.trim() === '' ? { name: 'nameRequired' as const } : {}),
    ...(phone ? { phone } : {}),
    ...(mode === 'delivery' ? validateAddress(draft.address, areas) : {}),
    ...(mode === 'takeaway' && pickupAt === undefined ? { pickup: 'noPickup' as const } : {}),
  };
}

export const hasErrors = (errors: PhoneDraftErrors) => Object.keys(errors).length > 0;

/**
 * The pickup time to send: the slot chosen, or as soon as possible when it's on offer, else
 * the first slot left (undefined: none left today).
 */
export function pickupToSend(
  chosen: string | null,
  options: { asap: Date | null; slots: readonly Date[] },
): string | null | undefined {
  if (chosen !== null && options.slots.some((s) => s.toISOString() === chosen)) return chosen;
  if (options.asap) return null;
  return options.slots[0]?.toISOString();
}

/** A phone order's details as the form edits them (payment isn't one of them). */
export function phoneDraftOf(order: Order): PhoneDraft {
  return {
    name: order.customerName,
    phone: order.customerPhone ?? '',
    pickupAt: order.pickup && !order.pickup.asap ? order.pickup.at : null,
    address: order.delivery?.address ?? { line: '', area: '', label: 'home' },
    paidNow: false,
  };
}

/**
 * PATCH …/orders/:id/details' body: only what changed from `before` (`pickupAt` as it will be
 * sent, for takeaway). Empty when nothing did.
 */
export function detailsChanges(
  before: PhoneDraft,
  after: PhoneDraft,
  mode: PhoneMode,
  pickupAt: string | null | undefined,
): OrderDetailsRequest {
  const name = after.name.trim();
  const address = cleanAddress(after.address);
  return {
    ...(name !== before.name ? { name } : {}),
    ...(after.phone !== before.phone ? { phone: after.phone } : {}),
    ...(mode === 'takeaway' && after.pickupAt !== before.pickupAt && pickupAt !== undefined
      ? { pickupAt }
      : {}),
    ...(mode === 'delivery' &&
    JSON.stringify(address) !== JSON.stringify(cleanAddress(before.address))
      ? { address }
      : {}),
  };
}

/** POST …/orders/phone's body from the pad. */
export function phoneRequest(
  draft: PhoneDraft,
  mode: PhoneMode,
  lines: PadLines,
  extra: {
    kitchenNote?: string;
    idempotencyKey: string;
    pickupAt: string | null;
    printHere?: boolean;
  },
): PhoneOrderRequest {
  return {
    customer: { name: draft.name.trim(), phone: draft.phone },
    fulfilment:
      mode === 'delivery'
        ? { mode, address: cleanAddress(draft.address) }
        : { mode, pickupAt: extra.pickupAt },
    ...(extra.kitchenNote ? { kitchenNote: extra.kitchenNote } : {}),
    lines: padRequest(lines),
    idempotencyKey: extra.idempotencyKey,
    ...(extra.printHere ? { printHere: true } : {}),
  };
}
