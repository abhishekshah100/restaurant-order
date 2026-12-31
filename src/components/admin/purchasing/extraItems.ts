import { parseCost, parseQuantity } from '@/lib/inventory';
import { draftKey } from '../inventory/draftKey';

/** Something not on the supplier's list, added by hand. */
export interface Extra {
  key: number;
  ingredientId: string;
  /** "pack:<id>", a unit code, or "" (the ingredient's unit). */
  measure: string;
  quantity: string;
  price: string;
}
/** An empty one, or one for an ingredient just added. */
export const blankExtra = (ingredientId = ''): Extra => ({
  key: draftKey(),
  ingredientId,
  measure: '',
  quantity: '',
  price: '',
});

/** What's wrong with an item added by hand, if anything. */
export const extraProblem = (e: Extra) => {
  if (!e.ingredientId) return 'ingredient';
  const n = parseQuantity(e.quantity);
  if (n === null || n <= 0) return 'quantity';
  if (e.price.trim() && parseCost(e.price) === null) return 'price';
  return null;
};
