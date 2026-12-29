import { describe, expect, it } from 'vitest';
import { isBigMove, ruledPrice, startingStep, typedAmount, typedPrice } from '@/lib/menuPrices';
import type { PriceRule } from '@/lib/menuPrices';

/* Many prices at once (Menu › Change prices): the sums, and what a typed price means. */

const raise = (by: number, step: PriceRule['step'] = 5, unit: PriceRule['unit'] = 'percent') =>
  ({ direction: 'raise', unit, by, step }) as const;
const lower = (by: number, step: PriceRule['step'] = 5, unit: PriceRule['unit'] = 'percent') =>
  ({ direction: 'lower', unit, by, step }) as const;

describe('a rule on a price', () => {
  it('goes to the nearest step, half up', () => {
    expect(ruledPrice(525, raise(5))).toBe(550); // 551.25
    expect(ruledPrice(125, raise(5))).toBe(130); // 131.25
    expect(ruledPrice(80, raise(5))).toBe(85); // 84
    expect(ruledPrice(50, raise(5, 1))).toBe(53); // 52.5
    expect(ruledPrice(110, raise(5, 1))).toBe(116); // 115.5, which floats as 115.50000000000001
    expect(ruledPrice(329, raise(10, 10))).toBe(360);
    expect(ruledPrice(100, raise(20, 1, 'amount'))).toBe(120);
    expect(ruledPrice(100, lower(20, 1, 'amount'))).toBe(80);
    expect(ruledPrice(525, lower(10))).toBe(475); // 472.5
  });

  it('never goes the other way by rounding, nor down to nothing', () => {
    expect(ruledPrice(80, raise(3))).toBe(80);
    expect(ruledPrice(102, raise(1, 10))).toBe(102); // 100 would be lower
    expect(ruledPrice(98, lower(1, 10))).toBe(98); // 100 would be higher
    expect(ruledPrice(20, lower(20, 1, 'amount'))).toBe(20);
    expect(ruledPrice(20, lower(150))).toBe(20);
    expect(ruledPrice(4, lower(50, 10))).toBe(4);
  });
});

it('starts on 5 when every price ends in 0 or 5', () => {
  expect(startingStep([525, 80, 1000])).toBe(5);
  expect(startingStep([525, 299])).toBe(1);
  expect(startingStep([525, 99.5])).toBe(1);
  expect(startingStep([])).toBe(1);
});

it('reads what is typed', () => {
  expect([' 250 ', '99.5', '99.50', '.5', '100.'].map(typedPrice)).toEqual([
    250, 99.5, 99.5, 0.5, 100,
  ]);
  for (const text of ['', '0', '-5', 'abc', '1e3', '10.555', '1000001', '1,200']) {
    expect(typedPrice(text), text).toBeNull();
  }
  expect(['7.5', '0', '-1', '', 'x'].map(typedAmount)).toEqual([7.5, null, null, null, null]);
});

it('finds a digit too many or too few', () => {
  expect([isBigMove(200, 2000), isBigMove(200, 20)]).toEqual([true, true]);
  expect([isBigMove(200, 300), isBigMove(200, 100)]).toEqual([false, false]);
});
