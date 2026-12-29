import type { CartLine, LineConfig } from '@/types/cart';
import type { Dish, Price } from '@/types/menu';
import type { OrderItem } from '@/types/order';
import type { AppliedOffer } from '@/types/promotion';
import { recordedConfig } from './lifecycle';

/*
 * An order's round being changed (restaurant-backend › ADR-124, orders › kept-prices.ts): what
 * was already ordered keeps the price and the automatic offer it was ordered with; what's new
 * takes the menu's price and the offers on now. The server's answer is the one that counts: the
 * order pad and the guest's cart work it out too, to show the amount the bill will have.
 */

/** A line as it's priced now: what was chosen, one unit's price, how many, the offer on it. */
type PricedLine = LineConfig & { unitPrice: Price; quantity: number; offer?: AppliedOffer };

/** A line, and what makes up its price: one part, or more when some of it keeps another price. */
export interface KeptRow<L> {
  line: L;
  /** In the order they were ordered, today's last; their quantities add up to the line's. */
  parts: L[];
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

/**
 * A round's lines as the menu prices them now, with as many of each as `items` (the round as it
 * was) already had at the price they were ordered at, up or down.
 */
export function keepOrderedPrices<L extends PricedLine>(
  lines: readonly L[],
  items: readonly Ordered[],
  menu: { getDish(slug: string): Dish | undefined },
): KeptRow<L>[] {
  const stored = items.flatMap((item) => {
    const dish = menu.getDish(item.dishSlug);
    return dish ? [{ item, dish, config: recordedConfig(item, dish), left: item.quantity }] : [];
  });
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
        row.parts.push(some(ordered, quantity));
      }
    }
  };
  match((line, config) => chosen(line) === chosen(config));
  match(
    (line, config, dish) =>
      line.dishSlug === config.dishSlug && pricedBy(line, dish) === pricedBy(config, dish),
  );

  return rows.map(({ line, left, parts }) => {
    const all = left > 0 ? [...parts, some(line, left)] : parts;
    const merged: L[] = [];
    for (const part of all) {
      const at = merged.findIndex((m) => sameTerms(m, part));
      if (at === -1) merged.push(part);
      else merged[at] = some(merged[at], merged[at].quantity + part.quantity);
    }
    return { line, parts: merged };
  });
}

/** The rows' parts one after another: the lines the bill is worked out from. */
export const billedLines = <L>(rows: readonly KeptRow<L>[]): L[] => rows.flatMap((r) => r.parts);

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
  const note: KeptNote =
    parts.length === 1
      ? { kind: 'kept', price: each(parts[0]), now }
      : { kind: 'split', parts: parts.map((p) => ({ count: p.quantity, price: each(p) })) };
  return note;
}
