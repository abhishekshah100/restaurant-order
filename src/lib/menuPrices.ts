import type { Dish, Price } from '@/types/menu';

/*
 * Many dish prices at once (Menu › Change prices), pure: a menu's prices as rows, what a
 * percentage or an amount makes of each, and what a typed price means. A new price is always
 * worked out from the price on the menu, so pressing +5% twice raises it once.
 */

/** One price: a dish's own, or one of its sizes' (each size has its own). */
export interface PriceRow {
  /** The size's id, "" for the dish's own price. */
  size: string;
  sizeName: string;
  was: Price;
}

/** Every price of a dish: one, or one per size. */
export const priceRowsOf = (dish: Pick<Dish, 'price' | 'variants'>): PriceRow[] =>
  dish.variants && dish.variants.length > 0
    ? dish.variants.map((v) => ({ size: v.id, sizeName: v.name, was: v.price }))
    : [{ size: '', sizeName: '', was: dish.price }];

export const ROUND_STEPS = [1, 5, 10] as const;
export type RoundStep = (typeof ROUND_STEPS)[number];

/** Rounded to 5 when every price already ends in 0 or 5, else to 1. */
export const startingStep = (prices: readonly Price[]): RoundStep =>
  prices.length > 0 && prices.every((p) => p % 5 === 0) ? 5 : 1;

export interface PriceRule {
  direction: 'raise' | 'lower';
  unit: 'percent' | 'amount';
  by: number;
  step: RoundStep;
}

/**
 * The price a rule makes of `was`, to the nearest step (half up). Rounding never turns it the
 * other way: raising doesn't lower a price, lowering doesn't raise one, and what would come to
 * nothing (or less) stays as it is.
 */
export function ruledPrice(was: Price, { direction, unit, by, step }: PriceRule): Price {
  const change = (unit === 'percent' ? (was * by) / 100 : by) * (direction === 'raise' ? 1 : -1);
  // Sums in floating point: 551.2499999 is 551.25.
  const exact = Math.round((was + change) * 1e6) / 1e6;
  const rounded = Math.floor(exact / step + 0.5) * step;
  if (rounded <= 0) return was;
  return direction === 'raise' ? Math.max(was, rounded) : Math.min(was, rounded);
}

const MAX_PRICE = 1_000_000;

/** A price as typed: above 0, at most two decimals; null for anything else. */
export function typedPrice(text: string): Price | null {
  const value = text.trim();
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(value)) return null;
  const price = Number(value);
  return price > 0 && price <= MAX_PRICE ? price : null;
}

/** "5", "7.5": how much to raise or lower by; null until it's a number above 0. */
export function typedAmount(text: string): number | null {
  const by = Number(text.trim());
  return text.trim() && Number.isFinite(by) && by > 0 ? by : null;
}

/** Moved by more than half: likely a digit too many or too few. */
export const isBigMove = (was: Price, price: Price): boolean =>
  price > was * 1.5 || price < was * 0.5;
