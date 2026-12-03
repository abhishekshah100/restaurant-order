import type { Dish } from '@/types/menu';

/*
 * Veg marks when a dish's variants can carry their own (2026-12-03): "Clear Soup" with Veg and
 * Chicken as one dish. A variant without its own mark has the dish's.
 */

type Marked = Pick<Dish, 'veg' | 'variants'>;

/** The marks a dish's choices carry: veg, non-veg, or both (a mixed dish). */
export function vegMarksOf(dish: Marked): { veg: boolean; nonVeg: boolean } {
  const marks = dish.variants?.length ? dish.variants.map((v) => v.veg ?? dish.veg) : [dish.veg];
  return { veg: marks.includes(true), nonVeg: marks.includes(false) };
}

/** A dish whose choices aren't all one mark. */
export const isMixedVeg = (dish: Marked): boolean => {
  const marks = vegMarksOf(dish);
  return marks.veg && marks.nonVeg;
};

/** The mark of the choice made (a variant's own, else the dish's). */
export const lineVeg = (dish: Marked, variantId?: string | null): boolean =>
  dish.variants?.find((v) => v.id === variantId)?.veg ?? dish.veg;
