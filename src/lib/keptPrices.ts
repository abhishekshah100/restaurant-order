import type { CartLine, LineConfig } from '@/types/cart';
import type { Dish, Price } from '@/types/menu';
import type { Order, OrderItem } from '@/types/order';
import type { AppliedOffer, ManualDiscount } from '@/types/promotion';
import { recordedConfig } from './lifecycle';
import { isOnSale } from './menu';
import type { BillDiscount } from './pricing';

/*
 * An order's round being changed (restaurant-backend › ADR-124, orders › kept-prices.ts): what
 * was already ordered keeps the price and the automatic offer it was ordered with; what's new
 * takes the menu's price and the offers on now. The server's answer is the one that counts: the
 * order pad and the guest's cart work it out too, to show the amount the bill will have.
 *
 * A discount staff gave on one of its dishes stays with the plates it was given on (ADR-125, orders
 * › kept-discounts.ts). A dish sold out since can stay, not more of it (ADR-126).
 */

/** A line as it's priced now: what was chosen, one unit's price, how many, the offer on it. */
type PricedLine = LineConfig & {
  unitPrice: Price;
  quantity: number;
  offer?: AppliedOffer;
  /** Which of the round's items it was, when staff gave a discount on that one. */
  discounted?: number;
};

/** A line, and what makes up its price: one part, or more when some of it keeps another price. */
export interface KeptRow<L> {
  line: L;
  /** In the order they were ordered, today's last; their quantities add up to the line's. */
  parts: L[];
  /** The most of it the round had: beyond that it's a new order (none when nothing's changed). */
  ordered: number;
}

/** An order's item, as much of it as its price needs. */
type Ordered = Pick<
  OrderItem,
  'dishSlug' | 'quantity' | 'unitPrice' | 'config' | 'variant' | 'offer'
>;

const sorted = (values: readonly string[]) => [...values].sort();

const optionList = (options: LineConfig['options']) =>
  Object.entries(options)
    .map(([id, name]) => `${id}=${name}`)
    .sort();

/**
 * What a unit's price comes from: the size, the add-ons and the choices that cost something. Not
 * the notes, what's left out, a free choice (a spice level), or a group the menu no longer has.
 */
function pricedBy(config: LineConfig, dish: Dish): string {
  const paid = Object.entries(config.options).filter(([id, name]) => {
    const group = dish.optionGroups?.find((g) => g.id === id);
    if (!group) return false;
    // A choice that's only a name is free.
    const choice = group.choices.find((c) => (typeof c === 'string' ? c : c.name) === name);
    return typeof choice !== 'string' && (!choice || (choice.price ?? 0) > 0);
  });
  return JSON.stringify([
    config.dishSlug,
    config.variantId ?? '',
    sorted(config.addOnIds),
    optionList(Object.fromEntries(paid)),
  ]);
}

/** Everything chosen: of two lines priced alike, each keeps its own item's price first. */
const chosen = (c: LineConfig) =>
  JSON.stringify([
    c.dishSlug,
    c.variantId ?? '',
    sorted(c.addOnIds),
    optionList(c.options),
    sorted(c.removals),
    sorted(c.instructions),
    c.note.trim(),
  ]);

/** The same price and offer each: one line on the bill (sums in floating point: 35.99… is 36). */
const sameTerms = (a: PricedLine, b: PricedLine) =>
  a.discounted === b.discounted &&
  a.unitPrice === b.unitPrice &&
  a.offer?.id === b.offer?.id &&
  a.offer?.name === b.offer?.name &&
  Math.abs((a.offer?.discount ?? 0) * b.quantity - (b.offer?.discount ?? 0) * a.quantity) < 1e-6;

/** `quantity` of a line, its offer in proportion. */
const some = <L extends PricedLine>(line: L, quantity: number): L => ({
  ...line,
  quantity,
  ...(line.offer
    ? { offer: { ...line.offer, discount: (line.offer.discount * quantity) / line.quantity } }
    : {}),
});

/** The discounts staff gave on a round's dishes. */
export const dishDiscounts = (order: Pick<Order, 'discounts'> | undefined, round?: number) =>
  (order?.discounts ?? []).filter(
    (d): d is ManualDiscount =>
      d.kind === 'manual' && d.scope === 'item' && d.item !== undefined && d.item.round === round,
  );

/**
 * A round's lines as the menu prices them now, with as many of each as `items` (the round as it
 * was) already had at the price they were ordered at, up or down. Items with one of the discounts
 * `given` are used up first, and their parts say which item they were.
 */
export function keepOrderedPrices<L extends PricedLine>(
  lines: readonly L[],
  items: readonly Ordered[],
  menu: { getDish(slug: string): Dish | undefined },
  given: readonly ManualDiscount[] = [],
): KeptRow<L>[] {
  const stored = items
    .flatMap((item, position) => {
      const dish = menu.getDish(item.dishSlug);
      const discounted = given.some((d) => d.item?.position === position) ? position : undefined;
      if (!dish) return [];
      return [{ item, dish, config: recordedConfig(item, dish), left: item.quantity, discounted }];
    })
    .sort((a, b) => Number(b.discounted !== undefined) - Number(a.discounted !== undefined));
  const rows = lines.map((line) => ({ line, left: line.quantity, parts: [] as L[] }));

  const match = (same: (line: L, config: LineConfig, dish: Dish) => boolean) => {
    for (const row of rows) {
      for (const was of stored) {
        const quantity = Math.min(row.left, was.left);
        if (quantity <= 0 || !same(row.line, was.config, was.dish)) continue;
        row.left -= quantity;
        was.left -= quantity;
        const { unitPrice, offer } = was.item;
        const ordered: L = { ...row.line, quantity: was.item.quantity, unitPrice, offer };
        if (!offer) delete ordered.offer;
        if (was.discounted !== undefined) ordered.discounted = was.discounted;
        row.parts.push(some(ordered, quantity));
      }
    }
  };
  match((line, config) => chosen(line) === chosen(config));
  match(
    (line, config, dish) =>
      line.dishSlug === config.dishSlug && pricedBy(line, dish) === pricedBy(config, dish),
  );

  /** What the round had more of, the same as this line, and no line has now. */
  const spare = (line: L) =>
    stored.reduce(
      (sum, { left, config, dish }) =>
        left > 0 &&
        line.dishSlug === config.dishSlug &&
        pricedBy(line, dish) === pricedBy(config, dish)
          ? sum + left
          : sum,
      0,
    );

  return rows.map(({ line, left, parts }) => {
    const all = left > 0 ? [...parts, some(line, left)] : parts;
    const merged: L[] = [];
    for (const part of all) {
      const at = merged.findIndex((m) => sameTerms(m, part));
      if (at === -1) merged.push(part);
      else merged[at] = some(merged[at]!, merged[at]!.quantity + part.quantity);
    }
    return { line, parts: merged, ordered: line.quantity - left + spare(line) };
  });
}

/** The rows' parts one after another: the lines the bill is worked out from. */
export const billedLines = <L>(rows: readonly KeptRow<L>[]): L[] => rows.flatMap((r) => r.parts);

/** What a discount takes off one row: from how many of its plates. */
export interface RowDiscount {
  discount: ManualDiscount;
  count: number;
  amountMinor: number;
}

/**
 * The discounts `given` on a round's dishes once it has these rows: a percentage counts on the
 * plates left, an amount stays whole (shared when they're on two rows, never more than they
 * cost). Two on one dish: the second counts on what the first left. `rows`: each row's. `bill`: one line each. `off`: those whose plates are gone.
 */
export function keptDiscounts<L extends PricedLine>(
  rows: readonly KeptRow<L>[],
  given: readonly ManualDiscount[],
  minorUnit: number,
): { rows: RowDiscount[][]; bill: BillDiscount[]; off: ManualDiscount[] } {
  const byRow: RowDiscount[][] = rows.map(() => []);
  const bill: BillDiscount[] = [];
  const off: ManualDiscount[] = [];
  /** What the discounts before took off each part. */
  const taken = new Map<L, number>();
  for (const discount of given) {
    const parts = rows.flatMap((row, index) =>
      row.parts.flatMap((part) =>
        part.discounted !== undefined && part.discounted === discount.item?.position
          ? [{ index, part }]
          : [],
      ),
    );
    if (parts.length === 0) {
      off.push(discount);
      continue;
    }
    const plates = parts.reduce((sum, { part }) => sum + part.quantity, 0);
    const whole = Math.round(discount.amount * minorUnit);
    const share = (quantity: number) => Math.floor((whole * quantity) / plates);
    const rest = parts.slice(1).reduce((sum, { part }) => sum + share(part.quantity), 0);
    let amountMinor = 0;
    parts.forEach(({ index, part }, i) => {
      const before = taken.get(part) ?? 0;
      const costs = Math.max(0, Math.round(partsTotal([part]).price * minorUnit) - before);
      const takes =
        discount.percent !== undefined
          ? Math.round((costs * discount.percent) / 100)
          : Math.min(costs, i === 0 ? whole - rest : share(part.quantity));
      taken.set(part, before + takes);
      amountMinor += takes;
      byRow[index]!.push({ discount, count: part.quantity, amountMinor: takes });
    });
    bill.push({ kind: 'manual', id: discount.id, reason: discount.reason, amountMinor });
  }
  return { rows: byRow, bill, off };
}

/**
 * The most a row can have when its dish can't be ordered now (sold out since): what the round had
 * of it. Undefined when it's on sale, or wasn't on the round.
 */
export function keptAtMost({ line, ordered }: KeptRow<LineConfig>, dish: Dish): number | undefined {
  return ordered > 0 && !isOnSale(dish, line.variantId) ? ordered : undefined;
}

/** What one of a line costs with its offer on. */
const each = (line: PricedLine) => line.unitPrice - (line.offer?.discount ?? 0) / line.quantity;

/** What a line comes to: at menu prices, and with its offers off. */
export const partsTotal = (parts: readonly PricedLine[]) => ({
  was: parts.reduce((sum, p) => sum + p.unitPrice * p.quantity, 0),
  price: parts.reduce((sum, p) => sum + p.unitPrice * p.quantity - (p.offer?.discount ?? 0), 0),
});

/**
 * Why a line costs what it does, when it isn't today's price: `kept` (all of it as ordered: what
 * one cost, and costs today) or `split` (some at each price). Null when it's simply today's.
 */
export type KeptNote =
  | { kind: 'kept'; price: Price; now: Price }
  | { kind: 'split'; parts: { count: number; price: Price }[] };

export function keptNote({ line, parts }: KeptRow<CartLine & { offer?: AppliedOffer }>) {
  const now = each(line);
  const differ = parts.some((p) => Math.abs(each(p) - now) > 1e-6);
  if (!differ) return null;
  // Some with a discount staff gave, some without: the same price all the same.
  const prices: { count: number; price: Price }[] = [];
  for (const part of parts) {
    const price = each(part);
    const same = prices.find((p) => Math.abs(p.price - price) < 1e-6);
    if (same) same.count += part.quantity;
    else prices.push({ count: part.quantity, price });
  }
  const note: KeptNote =
    prices.length === 1
      ? { kind: 'kept', price: prices[0]!.price, now }
      : { kind: 'split', parts: prices };
  return note;
}
