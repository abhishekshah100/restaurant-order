import { describe, expect, it } from 'vitest';
import { defaultConfig, unitPrice } from '@/lib/cartLine';
import {
  billedLines,
  keepOrderedPrices,
  keptDiscounts,
  keptNote,
  partsTotal,
} from '@/lib/keptPrices';
import type { CartLine, LineConfig } from '@/types/cart';
import type { Dish } from '@/types/menu';
import type { OrderItem } from '@/types/order';
import type { AppliedOffer, ManualDiscount } from '@/types/promotion';
import { testMenu } from '../apiState';

/*
 * A round being changed: what was ordered keeps its price and offer, what's new takes today's
 * (the server's rule: restaurant-backend › tests/db/keep-old-price.test.ts).
 */

const menu = testMenu();
const dish = (slug: string) => menu.getDish(slug) as Dish;
type Line = CartLine & { offer?: AppliedOffer };

const line = (
  slug: string,
  quantity: number,
  over: Partial<LineConfig> = {},
  offer?: AppliedOffer,
): Line => {
  const config = { ...defaultConfig(dish(slug)), ...over };
  const price = unitPrice(dish(slug), config);
  return { ...config, key: slug, quantity, unitPrice: price, ...(offer ? { offer } : {}) };
};
/** An item of the round, ordered at `price`. */
const item = (
  slug: string,
  quantity: number,
  price: number,
  over: Partial<LineConfig> = {},
  offer?: AppliedOffer,
) =>
  ({
    dishSlug: slug,
    quantity,
    unitPrice: price,
    config: { ...defaultConfig(dish(slug)), ...over },
    ...(offer ? { offer } : {}),
  }) as OrderItem;
const happy = (discount: number): AppliedOffer => ({
  id: 'happy-hour',
  labelKey: 'happyHour',
  name: 'Happy hour',
  discount,
});
const keep = (lines: Line[], items: OrderItem[]) => keepOrderedPrices(lines, items, menu);
const bill = (lines: Line[], items: OrderItem[]) =>
  billedLines(keep(lines, items)).map((l) => [l.quantity, l.unitPrice, l.offer?.discount ?? 0]);

// Dahi Kebab is 289 on the menu, Cold Coffee 179.
describe('keepOrderedPrices', () => {
  it('keeps the ordered price for what was ordered, up or down', () => {
    expect(bill([line('dahi-kebab', 2)], [item('dahi-kebab', 2, 250)])).toEqual([[2, 250, 0]]);
    expect(bill([line('dahi-kebab', 1)], [item('dahi-kebab', 2, 320)])).toEqual([[1, 320, 0]]);
  });

  it("takes today's price for more of it, in one line when the price is the same", () => {
    expect(bill([line('dahi-kebab', 3)], [item('dahi-kebab', 2, 250)])).toEqual([
      [2, 250, 0],
      [1, 289, 0],
    ]);
    expect(bill([line('dahi-kebab', 3)], [item('dahi-kebab', 2, 289)])).toEqual([[3, 289, 0]]);
    expect(bill([line('dahi-kebab', 3)], [])).toEqual([[3, 289, 0]]);
  });

  it('keeps an offer that is over, and adds none that started since', () => {
    expect(bill([line('cold-coffee', 3)], [item('cold-coffee', 2, 179, {}, happy(72))])).toEqual([
      [2, 179, 72],
      [1, 179, 0],
    ]);
    expect(bill([line('cold-coffee', 3, {}, happy(108))], [item('cold-coffee', 2, 179)])).toEqual([
      [2, 179, 0],
      [1, 179, 36],
    ]);
  });

  it('is the same dish with another note or free choice; not in another size or paid choice', () => {
    const tikka = { variantId: 'full', options: { spice: 'Medium' } };
    const ordered = [item('paneer-tikka', 1, 500, tikka)];
    expect(
      bill(
        [line('paneer-tikka', 1, { ...tikka, options: { spice: 'Hot' }, note: 'dry' })],
        ordered,
      ),
    ).toEqual([[1, 500, 0]]);
    expect(bill([line('paneer-tikka', 1, { ...tikka, variantId: 'half' })], ordered)).toEqual([
      [1, 329, 0],
    ]);
    const curry = [item('chettinad-curry', 1, 400, { options: { protein: 'Chicken' } })];
    expect(bill([line('chettinad-curry', 1, { options: { protein: 'Lamb' } })], curry)).toEqual([
      [1, 519, 0],
    ]);
  });

  it('says why a line costs what it does, only when it is not today’s price', () => {
    const notes = (lines: Line[], items: OrderItem[]) => keep(lines, items).map(keptNote);
    expect(notes([line('dahi-kebab', 2)], [item('dahi-kebab', 2, 289)])).toEqual([null]);
    expect(notes([line('dahi-kebab', 2)], [item('dahi-kebab', 2, 250)])).toEqual([
      { kind: 'kept', price: 250, now: 289 },
    ]);
    const [row] = keep([line('cold-coffee', 3)], [item('cold-coffee', 2, 179, {}, happy(72))]);
    expect(keptNote(row!)).toEqual({
      kind: 'split',
      parts: [
        { count: 2, price: 143 },
        { count: 1, price: 179 },
      ],
    });
    expect(partsTotal(row!.parts)).toEqual({ was: 537, price: 465 });
  });
});

describe('a discount staff gave on a dish of the round', () => {
  const given = (position: number, off: { percent: number } | { amount: number }) =>
    ({
      kind: 'manual',
      id: `d${position}`,
      scope: 'item',
      reason: 'regular',
      at: '',
      amount: 0,
      item: { round: 1, position, name: '' },
      ...off,
    }) as ManualDiscount;
  const kept = (lines: Line[], items: OrderItem[], discounts: ManualDiscount[]) =>
    keptDiscounts(keepOrderedPrices(lines, items, menu, discounts), discounts, 100);

  it('counts a percentage on the plates left, and keeps an amount whole up to what they cost', () => {
    const items = [item('dahi-kebab', 2, 250)];
    const one = [line('dahi-kebab', 1)];
    expect(kept(one, items, [given(0, { percent: 50 })]).bill).toMatchObject([
      { amountMinor: 12500 },
    ]);
    expect(kept(one, items, [given(0, { amount: 100 })]).bill).toMatchObject([
      { amountMinor: 10000 },
    ]);
    expect(kept(one, items, [given(0, { amount: 400 })]).bill).toMatchObject([
      { amountMinor: 25000 },
    ]);
  });

  it('shares an amount between two rows, as the server does, and says one price for both', () => {
    const noted = { ...line('dahi-kebab', 1, { note: 'less oil' }), key: 'noted' };
    const now = line('dahi-kebab', 1).unitPrice;
    const items = [item('dahi-kebab', 3, now)];
    const { rows, bill } = kept([line('dahi-kebab', 2), noted], items, [given(0, { amount: 100 })]);
    expect(rows.map(([r]) => [r!.count, r!.amountMinor])).toEqual([
      [2, 6667],
      [1, 3333],
    ]);
    expect(bill).toMatchObject([{ amountMinor: 10000 }]);
    // One with the discount and two more at the same price: nothing to say about the price.
    const [row] = keepOrderedPrices([line('dahi-kebab', 3)], [item('dahi-kebab', 1, now)], menu, [
      given(0, { percent: 10 }),
    ]);
    expect(row!.parts.map((p) => p.quantity)).toEqual([1, 2]);
    expect(keptNote(row!)).toBeNull();
  });

  it('counts a second one on what the first left, never past what the dish costs', () => {
    const items = [item('dahi-kebab', 1, 250)];
    const off = (...all: ({ percent: number } | { amount: number })[]) =>
      kept(
        [line('dahi-kebab', 1)],
        items,
        all.map((o, i) => ({ ...given(0, o), id: `d${i}` })),
      ).bill.map((d) => d.amountMinor);
    expect(off({ percent: 60 }, { percent: 60 })).toEqual([15000, 6000]);
    expect(off({ percent: 60 }, { amount: 200 })).toEqual([15000, 10000]);
    expect(off({ percent: 100 }, { percent: 100 })).toEqual([25000, 0]);
  });

  it('comes off with its dish', () => {
    const d = given(0, { percent: 50 });
    const items = [item('dahi-kebab', 1, 250), item('butter-naan', 1, 60)];
    expect(kept([line('butter-naan', 1)], items, [d])).toMatchObject({ bill: [], off: [d] });
  });
});
