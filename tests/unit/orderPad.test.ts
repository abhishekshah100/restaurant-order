import { describe, expect, it } from 'vitest';
import { defaultConfig, lineKey } from '@/lib/cartLine';
import {
  addLine,
  dishCount,
  emptyPhoneDraft,
  hasChoices,
  hasExtras,
  lastRoundItems,
  padRequest,
  padTotals,
  phoneDraftErrors,
  phoneRequest,
  pickupToSend,
  plainConfig,
  plainKey,
  setQuantity,
  sizeButtons,
  sizeName,
  detailsChanges,
  phoneDraftOf,
} from '@/lib/orderPad';
import type { MobileRules } from '@/types/branch';
import type { Dish } from '@/types/menu';
import type { Order } from '@/types/order';
import { testMenu } from '../apiState';

/* The waiter's order pad: which dishes need choices, lines adding up, totals, the request. */

const menu = testMenu('blr-indiranagar');
const kebab = menu.getDish('dahi-kebab') as Dish;
const tikka = menu.getDish('paneer-tikka') as Dish;
const biryani = menu.getDish('chicken-dum-biryani') as Dish;

describe('order pad', () => {
  it('asks for choices only for dishes with choice groups', () => {
    expect(hasChoices(kebab)).toBe(false);
    expect(hasChoices(tikka)).toBe(true);
    // Sizes alone: a button each on the row, or one tap when there's only one.
    expect(hasChoices(biryani)).toBe(false);
    expect(sizeButtons(biryani).map((s) => s.id)).toEqual(['quarter', 'half', 'full']);
    expect(sizeButtons(tikka)).toEqual([]);
    const oneSize = { ...biryani, variants: biryani.variants?.slice(0, 1) };
    expect(hasChoices(oneSize)).toBe(false);
    expect(sizeButtons(oneSize)).toEqual([]);
    expect(hasExtras(biryani)).toBe(true);
    expect(hasExtras(kebab)).toBe(false);
  });

  it('names a size by its first part, or in full when two start the same', () => {
    const sizes = biryani.variants ?? [];
    expect(sizes.map((s) => sizeName(sizes, s))).toEqual(['Quarter', 'Half', 'Full']);
    const packs = [{ name: 'Veg · 6 pcs' }, { name: 'Veg · 10 pcs' }, { name: 'Chicken · 6 pcs' }];
    expect(packs.map((s) => sizeName(packs, s))).toEqual([
      'Veg · 6 pcs',
      'Veg · 10 pcs',
      'Chicken',
    ]);
  });

  it('adds a size at its own price, on a line of its own', () => {
    const lines = addLine(
      addLine([], biryani, plainConfig(biryani, 'half')),
      biryani,
      plainConfig(biryani, 'full'),
    );
    expect(lines.map((l) => [l.variantId, l.unitPrice])).toEqual([
      ['half', 429],
      ['full', 749],
    ]);
    expect(lines[0]?.key).toBe(plainKey(biryani, 'half'));
  });

  it('repeats the last round that was not cancelled, or the items without rounds', () => {
    const items = (slug: string) => [{ dishSlug: slug }] as unknown as Order['items'];
    const round = (number: number, status: string, slug: string) =>
      ({ number, status, items: items(slug) }) as unknown as NonNullable<Order['rounds']>[number];
    const rounds = [
      round(1, 'served', 'a'),
      round(2, 'preparing', 'b'),
      round(3, 'cancelled', 'c'),
    ];
    expect(lastRoundItems({ rounds, items: items('all') })).toEqual(items('b'));
    expect(lastRoundItems({ items: items('all') })).toEqual(items('all'));
    expect(lastRoundItems({ rounds: [round(1, 'cancelled', 'a')], items: items('all') })).toEqual(
      [],
    );
  });

  it('adds the same dish and choices to one line, other choices to another', () => {
    let lines = addLine([], kebab, defaultConfig(kebab));
    lines = addLine(lines, kebab, defaultConfig(kebab));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: plainKey(kebab), quantity: 2, unitPrice: kebab.price });

    const half = defaultConfig(tikka);
    const full = { ...half, variantId: tikka.variants?.[1]?.id };
    lines = addLine(addLine(lines, tikka, half, 2), tikka, full);
    expect(lines).toHaveLength(3);
    expect(dishCount(lines, tikka.slug)).toBe(3);
    expect(lines[2]!.unitPrice).toBe(tikka.variants?.[1]?.price);
  });

  it('changes a quantity and takes a line off at 0', () => {
    const lines = addLine([], kebab, defaultConfig(kebab));
    expect(setQuantity(lines, plainKey(kebab), 3)[0]!.quantity).toBe(3);
    expect(setQuantity(lines, plainKey(kebab), 0)).toEqual([]);
  });

  it('totals items and menu prices, and sends what was chosen', () => {
    const half = defaultConfig(tikka);
    const lines = addLine(addLine([], kebab, defaultConfig(kebab), 2), tikka, {
      ...half,
      note: 'No onion',
    });
    expect(padTotals(lines)).toEqual({
      items: 3,
      total: kebab.price * 2 + (tikka.variants?.[0]?.price ?? 0),
    });
    const request = padRequest(lines);
    expect(request[1]).toMatchObject({ dishSlug: 'paneer-tikka', quantity: 1, note: 'No onion' });
    expect(request[1]).not.toHaveProperty('key');
    expect(request[1]).not.toHaveProperty('unitPrice');
    expect(lineKey(request[1]!)).toBe(lines[1]!.key);
  });
});

describe('a phone order on the pad', () => {
  const NEPAL: MobileRules = {
    dialCode: '+977',
    length: 10,
    pattern: '^9[78]\\d{8}$',
    groups: [3, 7],
    separator: '-',
    showDialCode: true,
  };
  const areas = ['Thamel', 'Lazimpat'];
  const filled = {
    ...emptyPhoneDraft(),
    name: ' Sita Sharma ',
    phone: '9841234567',
    address: { line: ' 12 Lake Road ', area: 'Thamel', label: 'home' as const, landmark: ' ' },
  };

  it('needs a name, a mobile number of the branch’s country, and an address for delivery', () => {
    expect(phoneDraftErrors(emptyPhoneDraft(), 'delivery', NEPAL, areas, null)).toEqual({
      name: 'nameRequired',
      phone: 'phoneLength',
      line: 'lineRequired',
      area: 'areaRequired',
    });
    expect(
      phoneDraftErrors({ ...filled, phone: '9612345678' }, 'takeaway', NEPAL, areas, null),
    ).toEqual({ phone: 'phonePrefix' });
    expect(phoneDraftErrors(filled, 'delivery', NEPAL, areas, null)).toEqual({});
    // Takeaway with no pickup time left today.
    expect(phoneDraftErrors(filled, 'takeaway', NEPAL, areas, undefined)).toEqual({
      pickup: 'noPickup',
    });
  });

  it('sends as soon as possible, the slot chosen, or the first slot when ASAP is off', () => {
    const slots = [new Date('2026-10-15T14:15:00Z'), new Date('2026-10-15T14:30:00Z')];
    const asap = new Date('2026-10-15T14:05:00Z');
    expect(pickupToSend(null, { asap, slots })).toBeNull();
    expect(pickupToSend('2026-10-15T14:30:00.000Z', { asap, slots })).toBe(
      '2026-10-15T14:30:00.000Z',
    );
    // A slot gone since it was picked: as soon as possible instead.
    expect(pickupToSend('2026-10-15T13:00:00.000Z', { asap, slots })).toBeNull();
    expect(pickupToSend(null, { asap: null, slots })).toBe('2026-10-15T14:15:00.000Z');
    expect(pickupToSend(null, { asap: null, slots: [] })).toBeUndefined();
  });

  it('builds the request: the customer, how it reaches them, the lines', () => {
    const lines = addLine([], kebab, defaultConfig(kebab), 2);
    const extra = { idempotencyKey: 'pad-key-12345', pickupAt: null };
    expect(phoneRequest(filled, 'delivery', lines, extra)).toEqual({
      customer: { name: 'Sita Sharma', phone: '9841234567' },
      fulfilment: {
        mode: 'delivery',
        address: { line: '12 Lake Road', area: 'Thamel', label: 'home' },
      },
      lines: padRequest(lines),
      idempotencyKey: 'pad-key-12345',
    });
    expect(
      phoneRequest(filled, 'takeaway', lines, { ...extra, kitchenNote: 'Less spicy' }),
    ).toMatchObject({
      fulfilment: { mode: 'takeaway', pickupAt: null },
      kitchenNote: 'Less spicy',
    });
  });
});

describe("a phone order's details changed", () => {
  const order = {
    id: 'BLR-001',
    mode: 'delivery',
    customerName: 'Sita Sharma',
    customerPhone: '9811122233',
    delivery: { address: { line: '12 Lake Road', area: 'Domlur', label: 'home' } },
  } as unknown as Order;

  it('fills the form from the order, and sends only what changed', () => {
    const before = phoneDraftOf(order);
    expect(before).toMatchObject({ name: 'Sita Sharma', phone: '9811122233', pickupAt: null });
    expect(detailsChanges(before, before, 'delivery', null)).toEqual({});
    const after = {
      ...before,
      name: ' Sita Rai ',
      address: { ...before.address, line: '4 Church Street' },
    };
    expect(detailsChanges(before, after, 'delivery', null)).toEqual({
      name: 'Sita Rai',
      address: { line: '4 Church Street', area: 'Domlur', label: 'home' },
    });
  });

  it('sends a new pickup time only for takeaway, as it will be sent', () => {
    const before = phoneDraftOf({ ...order, mode: 'takeaway', delivery: undefined } as Order);
    const later = { ...before, pickupAt: '2026-10-15T14:15:00.000Z' };
    expect(detailsChanges(before, later, 'takeaway', '2026-10-15T14:15:00.000Z')).toEqual({
      pickupAt: '2026-10-15T14:15:00.000Z',
    });
    // No time left today to send: nothing about the time.
    expect(detailsChanges(before, later, 'takeaway', undefined)).toEqual({});
  });
});
