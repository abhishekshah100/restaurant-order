import { describe, expect, it } from 'vitest';
import { payScreens, payWays, withPayWay, type PayScreen } from '@/lib/branchSettings';
import type { PaymentChoices, PaymentSettings } from '@/types/branchSettings';

/*
 * Settings › Ways to pay: one switch per way to pay over the lists each screen keeps. What the
 * lists hold beside the way switched stays exactly as it was.
 */

const option = (id: string) => ({ id, labelKey: id });
const online = ['esewa', 'khalti', 'fonepay'];
const choices = {
  checkout: [...online, 'counter'].map(option),
  bill: online.map(option),
  takeaway: [...online, 'pickup'].map(option),
  delivery: [...online, 'cod'].map(option),
  atTable: ['cash', 'esewa', 'khalti', 'fonepay', 'card'],
  qr: online,
} as unknown as PaymentChoices;

const channel = (methods: string[], recommended: string | null = null) => ({
  methods,
  recommended,
});
const nepal = {
  checkout: channel(['khalti', 'esewa', 'counter'], 'khalti'),
  bill: channel(['esewa', 'khalti']),
  takeaway: channel(['esewa', 'khalti', 'pickup'], 'esewa'),
  delivery: channel(['esewa', 'cod']),
  atTable: ['cash', 'esewa', 'khalti', 'card'],
} as unknown as PaymentSettings;

const ALL = payScreens(['dineIn', 'takeaway', 'delivery']);
const ways = (value = nepal, screens: readonly PayScreen[] = ALL) =>
  payWays(value, choices, screens);
const set = (
  way: Parameters<typeof withPayWay>[1],
  on: boolean,
  value = nepal,
  screens: readonly PayScreen[] = ALL,
) => withPayWay(value, way, on, choices, screens, nepal);

describe('the ways to pay', () => {
  it('are one each, in the country’s order, paying in person last', () => {
    expect(ways().map((w) => w.id)).toEqual(['esewa', 'khalti', 'fonepay', 'card', 'cash']);
  });

  it('say which screens they can be on, and are on', () => {
    const of = (id: string) => ways().find((w) => w.id === id)!;
    expect(of('esewa')).toMatchObject({ screens: ALL, on: ALL });
    expect(of('khalti').on).toEqual(['checkout', 'bill', 'atTable', 'takeaway']);
    expect(of('fonepay').on).toEqual([]);
    // Counter, on pickup, to the rider and cash at the table are one way; the bill is online only.
    expect(of('cash')).toMatchObject({
      screens: ['checkout', 'atTable', 'takeaway', 'delivery'],
      on: ['checkout', 'atTable', 'takeaway', 'delivery'],
    });
    expect(of('card').screens).toEqual(['atTable']);
  });

  it('count only the screens asked about', () => {
    const khalti = ways(nepal, payScreens(['dineIn'])).find((w) => w.id === 'khalti')!;
    expect(khalti.on).toEqual(khalti.screens);
    expect(payScreens(['takeaway', 'delivery'])).toEqual(['takeaway', 'delivery']);
  });
});

describe('switching a way', () => {
  it('off takes it off every screen, with its Fastest mark, and nothing else', () => {
    const off = set('khalti', false);
    expect(off).toEqual({
      checkout: channel(['esewa', 'counter']),
      bill: channel(['esewa']),
      takeaway: channel(['esewa', 'pickup'], 'esewa'),
      delivery: nepal.delivery,
      atTable: ['cash', 'esewa', 'card'],
    });
    expect(ways(off).find((w) => w.id === 'khalti')?.on).toEqual([]);
  });

  it('off and on again puts it back as saved, and on where it wasn’t', () => {
    const back = set('khalti', true, set('khalti', false));
    expect(back).toEqual({
      ...nepal,
      // In its place in the country's order: after eSewa, before paying the rider.
      delivery: channel(['esewa', 'khalti', 'cod']),
    });
    // One that was on everywhere: exactly what was saved, so nothing is left to save.
    expect(set('esewa', true, set('esewa', false))).toEqual(nepal);
    expect(set('cash', true, set('cash', false))).toEqual(nepal);
  });

  it('on puts a new way in the country’s order everywhere it can be', () => {
    const on = set('fonepay', true);
    expect(on.checkout.methods).toEqual(['khalti', 'esewa', 'fonepay', 'counter']);
    expect(on.bill.methods).toEqual(['esewa', 'khalti', 'fonepay']);
    expect(on.takeaway.methods).toEqual(['esewa', 'khalti', 'fonepay', 'pickup']);
    expect(on.atTable).toEqual(['cash', 'esewa', 'khalti', 'fonepay', 'card']);
    // The marks stay where they are.
    expect(on.checkout.recommended).toBe('khalti');
    expect(on.bill.recommended).toBeNull();
  });

  it('leaves the screens of a way to order the package hasn’t', () => {
    const off = set('esewa', false, nepal, payScreens(['dineIn']));
    expect(off.takeaway).toBe(nepal.takeaway);
    expect(off.delivery).toBe(nepal.delivery);
  });

  it('never takes a Fastest mark given since, nor gives back one of another way', () => {
    const marked = {
      ...set('khalti', false),
      checkout: channel(['esewa', 'counter'], 'esewa'),
    } as unknown as PaymentSettings;
    expect(set('khalti', true, marked).checkout.recommended).toBe('esewa');
    // Its own mark taken away, then another way switched: still none.
    const unmarked = {
      ...nepal,
      takeaway: channel(['esewa', 'khalti', 'pickup']),
    } as unknown as PaymentSettings;
    expect(set('fonepay', true, unmarked).takeaway.recommended).toBeNull();
  });

  it('turns every way of paying in person with one switch', () => {
    const off = set('cash', false);
    expect(off.checkout.methods).toEqual(['khalti', 'esewa']);
    expect(off.takeaway.methods).toEqual(['esewa', 'khalti']);
    expect(off.delivery.methods).toEqual(['esewa']);
    expect(off.atTable).toEqual(['esewa', 'khalti', 'card']);
  });
});
